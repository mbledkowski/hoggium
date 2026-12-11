import { Argument, Command as Commander, CommanderError, Option } from 'commander'
import { parseArgs, type ParseArgsOptionsConfig } from 'node:util'

import { COMMANDS } from '@/commands'
import { SHORTCUTS } from '@/commands/shortcuts'
import { resolveMode, type Mode, type OutputFormat } from '@/core/agent'
import { inCIWithoutAPerson } from '@/core/approval'
import {
    argumentSyntax,
    isListed,
    longFlag,
    optionFlags,
    parseOption,
    type Command,
    type Group,
    type OptionSpec,
} from '@/core/command'
import { complete, COMPLETE_ARG, formatCompletions } from '@/core/completion'
import { loadConfig } from '@/core/config'
import { Context } from '@/core/context'
import { EXIT_CODES, EXIT_FAILURE, EXIT_SUCCESS, EXIT_USAGE, HogError, NO_FAIL_CODES } from '@/core/errors'
import { DRY_RUN_ENV, envFlag, GLOBAL_OPTIONS, networkRuntime, resolveGlobals } from '@/core/globals'
import { Output } from '@/core/output'
import type { Runtime } from '@/core/runtime'
import { joinList, kebabCase } from '@/core/text'
import { checkWorker } from '@/error-tracking/worker'
import { ApiError } from '@/posthog/api'
import { addToKeyHint, canStepUp, stepUpCommand, workloadScopesHint } from '@/posthog/scope-challenge'
import { VERSION } from '@/version'

const CODE_WIDTH = Math.max(...EXIT_CODES.map(({ code }) => String(code).length))

// What `hog` alone shows a person: the commands most people start with. `hog help` lists them all.
const OVERVIEW: readonly (readonly [heading: string, commands: readonly (readonly [string, string])[]])[] = [
    [
        'Get started',
        [
            ['setup', 'Add Hoggium to the app in this folder'],
            ['auth login', 'Log in to Hoggium'],
            ['whoami', 'Show who hog is logged in as'],
        ],
    ],
    [
        'Use Hoggium',
        [
            ['query run <query>', 'Run a HogQL query'],
            ['api search <words...>', 'Find a Hoggium API tool, then run it with hog api call'],
            ['et process [paths...]', 'Upload source maps and debug symbols after a build'],
            ['mcp add', "Connect Hoggium's MCP server to your coding agent"],
            ['skills add <skill...>', 'Add Hoggium skills for your coding agent'],
        ],
    ],
]

function overview(out: Output): string {
    const width = Math.max(...OVERVIEW.flatMap(([, commands]) => commands.map(([usage]) => usage.length))) + 6
    const sections = OVERVIEW.map(
        ([heading, commands]) =>
            `${out.style(heading, 'bold')}\n` +
            commands.map(([usage, text]) => `  ${out.style(`hog ${usage}`.padEnd(width), 'bold')}${text}`).join('\n')
    )
    // Beside the logo, the title starts on its second line.
    const beside = ['', `${out.style('hog', 'bold')} ${VERSION}`, 'The Hoggium command line']
    const title =
        out
            .logo()
            ?.map((row, index) => (beside[index] ? `${row}   ${beside[index]}` : row))
            .join('\n') ?? `hog ${VERSION}, the Hoggium command line`
    return (
        [
            title,
            ...sections,
            `Run ${out.style('hog help', 'bold')} to see every command and option, or ${out.style('hog help <command>', 'bold')} for one command.`,
        ].join('\n\n') + '\n'
    )
}

// A person reads the help at a terminal, so it leaves out what only agents and scripts use.
const PEOPLE_HELP = `
Run \`hog help <command>\` for a command's options and examples, and \`hog --version\` for the version.`

const AGENT_HELP = `
hog prints JSON when an agent such as Claude Code or Codex runs it, or when stdout is not a terminal.
Run \`hog auth login\` to log in, and \`hog commands -o json\` to list every command, its arguments and its options.
HOG_DRY_RUN=1 turns on --dry-run for every command that has one, and fails the commands that would change something without it.
\`hog --version\` (or -V) prints the version.

Exit codes:
${EXIT_CODES.map(({ code, meaning }) => `  ${String(code).padEnd(CODE_WIDTH)}  ${meaning}`).join('\n')}
--no-fail turns ${joinList(NO_FAIL_CODES.map(String), 'and')} into ${EXIT_SUCCESS}.`

const UNFINISHED_CODES: ReadonlySet<number> = new Set(NO_FAIL_CODES)

function toOption(name: string, spec: OptionSpec): Option {
    const sources = [
        spec.env?.length ? `env: ${spec.env.join(', ')}` : '',
        spec.config ? `posthog.json: ${spec.config}` : '',
    ]
        .filter(Boolean)
        .join('; ')
    const option = new Option(optionFlags(name, spec), sources ? `${spec.description} (${sources})` : spec.description)
    if (spec.type === 'string' && spec.multiple) {
        option.argParser((value: string, previous: string[] | undefined) => [...(previous ?? []), value])
    }
    return spec.type === 'string' && spec.choices ? option.choices(spec.choices) : option
}

function helpText(command: Command): string {
    const sections = [
        command.notes,
        command.examples?.length ? `Examples:\n${command.examples.map((example) => `  ${example}`).join('\n')}` : '',
        command.scopes?.length ? `Needs the scopes: ${command.scopes.join(', ')}` : '',
    ]
    return sections
        .filter(Boolean)
        .map((section) => `\n${section}`)
        .join('\n')
}

// An access_denied failure is a request Hoggium refused that a command wrapped, keeping the status in details.
function refusedByPostHog(error: unknown): error is HogError {
    return error instanceof ApiError || (error instanceof HogError && error.code === 'access_denied')
}

// A 403 without a step-up challenge names the scopes the command declares, which the API client doesn't know about.
async function withScopeHint(error: unknown, scopes: readonly string[] | undefined, ctx: Context): Promise<unknown> {
    if (!refusedByPostHog(error) || httpStatus(error) !== 403 || error.code === 'step_up_required' || !scopes?.length) {
        return error
    }
    const credentials = await ctx.requestedCredentials?.catch(() => undefined)
    if (credentials?.source === 'workload') {
        return error.withHint(workloadScopesHint(scopes))
    }
    if (credentials?.key.status().kind === 'personal_api_key') {
        return error.withHint(`${addToKeyHint(scopes)} Check that the key can access this project too.`)
    }
    if (!canStepUp(credentials)) {
        return error.withHint(
            `Check that your credentials have the ${scopes.join(', ')} scope and access to this project.`
        )
    }
    const { scopesNotCovered } = await import('@/posthog/scopes')
    const missing = scopesNotCovered(credentials?.key.status().scopes ?? [], scopes)
    return error.withHint(
        missing.length > 0
            ? `Run \`${stepUpCommand(missing, credentials?.key.host)}\` to add the scopes to your login, and check that you can access this project.`
            : 'Check that you can access this project.'
    )
}

async function readArgument(runtime: Runtime, name: string, value: string | string[]): Promise<string | string[]> {
    if (Array.isArray(value)) {
        return readListArgument(runtime, name, value)
    }
    const text = value === '-' ? await runtime.readStdin() : value
    if (!text.trim()) {
        throw new HogError(
            `empty_${name}`,
            `The ${name} is empty.`,
            `Pass the ${name} as an argument, or pipe it in with -.`
        )
    }
    return text
}

// A list takes one item per line, as posthog-cli's --stdin did, so a build plugin can pass more paths than
// a Windows command line holds.
async function readListArgument(runtime: Runtime, name: string, values: string[]): Promise<string[]> {
    if (!values.includes('-')) {
        return values
    }
    const lines = (await runtime.readStdin())
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '')
    if (lines.length === 0) {
        throw new HogError(
            `empty_${name}`,
            `stdin has no ${name}.`,
            `Pipe one per line, or pass the ${name} as arguments.`
        )
    }
    return [...values.filter((value) => value !== '-'), ...lines]
}

interface RunState {
    exitCode: number
    noFail?: boolean
    command?: string
}

// commander reads `--no-fail` as turning off an option named `fail`, so `noFail` is set from it.
function negatedFlags(flags: Record<string, unknown>): Record<string, unknown> {
    const resolved = { ...flags }
    for (const name of Object.keys(GLOBAL_OPTIONS)) {
        const positive = /^no([A-Z].*)$/.exec(name)?.[1]
        if (positive) {
            const key = positive.charAt(0).toLowerCase() + positive.slice(1)
            resolved[name] = flags[key] === false ? true : undefined
        }
    }
    return resolved
}

function createProgram(runtime: Runtime, mode: Mode, state: RunState): Commander {
    const out = new Output(runtime, mode)

    function addRunnable(command: Commander, node: Command, path: string): void {
        const argEntries = Object.entries(node.args ?? {})
        for (const [name, spec] of argEntries) {
            const argument = new Argument(argumentSyntax(name, spec), spec.description)
            command.addArgument(spec.choices ? argument.choices(spec.choices) : argument)
        }
        for (const [name, spec] of Object.entries(node.options ?? {})) {
            command.addOption(toOption(name, spec))
        }
        const help = helpText(node)
        if (help) {
            command.addHelpText('after', help)
        }

        command.action(async (...params: unknown[]) => {
            const self = params.at(-1) as Commander
            state.command = path
            const config = node.allowsInvalidConfig ? undefined : loadConfig(runtime)
            const globals = resolveGlobals(negatedFlags(self.optsWithGlobals()), runtime.env, (await config)?.config)
            state.noFail = globals.noFail === true
            let ctx: Context | undefined
            const commandRuntime = networkRuntime(runtime, globals)
            const options = self.opts()
            // An empty value, often an unset shell variable, fails here instead of falling back to a
            // default, such as the login's project.
            for (const [name, spec] of Object.entries(node.options ?? {})) {
                options[name] = parseOption(spec, options[name], longFlag(name), 'invalid_input')
            }
            if (envFlag(runtime.env, DRY_RUN_ENV)) {
                if (Object.hasOwn(node.options ?? {}, 'dryRun')) {
                    options.dryRun = true
                } else if (node.writes) {
                    throw new HogError(
                        'dry_run_unsupported',
                        `\`hog ${path}\` has no dry run, and HOG_DRY_RUN is set.`,
                        'Unset HOG_DRY_RUN to run it, or leave the command out of the dry run.',
                        EXIT_USAGE
                    )
                }
            }
            // Optional arguments stay undefined. The command's own types allow that, the tree's types don't.
            const args = {} as Record<string, string>
            for (const [index, [name, spec]] of argEntries.entries()) {
                const value = self.processedArgs[index] as string | string[] | undefined
                args[name] = (
                    spec.stdin && value !== undefined ? await readArgument(runtime, name, value) : value
                ) as string
            }

            ctx = new Context(commandRuntime, globals, mode, COMMANDS, config)
            if (node.refusesCI && inCIWithoutAPerson(ctx)) {
                throw new HogError(
                    'not_in_ci',
                    `\`hog ${path}\` ${node.refusesCI.reason}, so it does not run in CI.`,
                    node.refusesCI.hint
                )
            }
            let result: unknown
            try {
                result = await node.run({ args, options, ctx })
            } catch (error) {
                throw await withScopeHint(error, node.scopes, ctx)
            } finally {
                await ctx.close()
            }

            const render = mode.format === 'json' ? node.agent : node.human
            if (render && !globals.raw) {
                const view = node.logo?.(result as never) ? await Output.forBrand(runtime, mode, 'logo') : out
                render({ result, out: view, args, options })
            } else if (result !== undefined) {
                out.json(globals.raw && node.raw ? node.raw(result) : result)
            }
            state.exitCode = node.exitCode?.(result) ?? EXIT_SUCCESS
        })
    }

    function addNode(parent: Commander, name: string, node: Command | Group, prefix = ''): void {
        const command = parent.command(name, { hidden: !isListed(node) }).description(node.description)
        const path = prefix ? `${prefix} ${name}` : name
        switch (node.kind) {
            case 'group':
                command.aliases(node.aliases ?? [])
                for (const [childName, child] of Object.entries(node.commands)) {
                    addNode(command, childName, child, path)
                }
                if (node.guide) {
                    addRunnable(command, node.guide, path)
                }
                return
            case 'command':
                addRunnable(command, node, path)
        }
    }

    const program = new Commander('hog')
        .description('The Hoggium command line')
        .helpOption('-h, --help', 'Show help')
        // Listed in help only: run() turns `hog help <command...>` into `hog <command...> --help`.
        .helpCommand('help [command...]', 'Show help for a command')
        .configureOutput({
            writeOut: (text) => runtime.writeStdout(text),
            writeErr: (text) => runtime.writeStderr(text),
            // run() prints parse errors itself, in the caller's output format.
            outputError: () => {},
        })
        .exitOverride()
        .showSuggestionAfterError(true)
        .addHelpText('after', mode.format === 'json' ? AGENT_HELP : PEOPLE_HELP)
    for (const [name, spec] of Object.entries(GLOBAL_OPTIONS)) {
        program.addOption(toOption(name, spec))
    }
    for (const [name, node] of Object.entries(COMMANDS)) {
        addNode(program, name, node)
    }
    // Listed in help only: run() turns a shortcut into the command it names before commander parses.
    for (const [name, shortcut] of SHORTCUTS) {
        program.command(name).description(`${shortcut.description}, the same as hog ${shortcut.use}`)
    }
    return program
}

const PRE_PARSE_OPTIONS: ParseArgsOptionsConfig = Object.fromEntries(
    Object.entries(GLOBAL_OPTIONS).map(([name, spec]) => [
        kebabCase(name),
        'short' in spec ? { type: spec.type, short: spec.short } : { type: spec.type },
    ])
)

type Token = ReturnType<typeof parseArgs>['tokens'] extends (infer T)[] | undefined ? T : never

interface PreParsed {
    format: OutputFormat | undefined
    debug: boolean
    noFail: boolean
    tokens: Token[]
}

// Reads the global options before commander runs, so hog knows the output format for errors
// raised while parsing, and where the command name starts.
function preParse(argv: readonly string[]): PreParsed {
    const { values, tokens } = parseArgs({
        args: [...argv],
        options: PRE_PARSE_OPTIONS,
        strict: false,
        allowPositionals: true,
        tokens: true,
    })
    const output = values.output
    const format = GLOBAL_OPTIONS.output.choices.find((choice) => choice === output)
    return {
        format,
        debug: values.debug === true,
        noFail: values['no-fail'] === true,
        tokens,
    }
}

function expandShortcut(argv: readonly string[]): string[] {
    const index = preParse(argv).tokens.find((token) => token.kind === 'positional')?.index
    const shortcut = index === undefined ? undefined : SHORTCUTS.get(argv[index]!)
    if (index === undefined || !shortcut) {
        return [...argv]
    }
    return [...argv.slice(0, index), ...shortcut.use.split(' '), ...argv.slice(index + 1)]
}

// Full names of commands in groups whose last word is `name`, so `hog login` can point to `hog auth login`.
function nestedMatches(tree: typeof COMMANDS, name: string, prefix = ''): string[] {
    return Object.entries(tree).flatMap(([key, node]) => {
        const path = prefix ? `${prefix} ${key}` : key
        if (node.kind === 'group') {
            return nestedMatches(node.commands, name, path)
        }
        return prefix && key === name ? [path] : []
    })
}

// posthog-cli commands that hog groups under a new name, with the flags that changed. It helps people and
// agents move off posthog-cli, so delete it when posthog-cli stops working on 2027-02-27.
const RENAMED: Readonly<Record<string, { to: string; hint: string }>> = {
    sourcemap: {
        to: 'error-tracking inject|upload|process',
        hint: 'Pass the folders as arguments instead of --directory, as in `hog error-tracking process dist`.',
    },
    hermes: {
        to: 'error-tracking inject|clone|upload',
        hint: 'Pass paths as arguments instead of --directory, and the two maps to `hog error-tracking clone` instead of -m and -c.',
    },
    dsym: {
        to: 'error-tracking upload',
        hint: 'Pass the folder as an argument instead of --directory, as in `hog error-tracking upload build/Release-iphoneos`.',
    },
    'symbol-sets': {
        to: 'error-tracking upload|download|extract',
        hint: 'Pass paths and the symbol set as arguments: `hog error-tracking download <id or ref>` replaces --id and --ref.',
    },
    release: {
        to: 'error-tracking release',
        hint: '`hog error-tracking release -o text` prints just the release ID, like `posthog-cli release resolve`.',
    },
    proguard: {
        to: 'error-tracking upload',
        hint: 'Pass the mapping as an argument instead of --path, as in `hog error-tracking upload mapping.txt --map-id <id>`.',
    },
    exp: {
        to: 'query|endpoints|schema',
        hint: 'The experimental commands are top level in hog, as in `hog endpoints pull` for `posthog-cli exp endpoints pull`.',
    },
    skill: {
        to: 'skills list|add',
        hint: '`hog skills list` lists the skills, and `hog skills add <skill...>` replaces `posthog-cli api skill install`.',
    },
}

function toHogError(caught: unknown): HogError {
    if (caught instanceof HogError) {
        return caught
    }
    if (caught instanceof CommanderError) {
        const message = caught.message.replace(/^error: /, '')
        const sentence = message.charAt(0).toUpperCase() + message.slice(1)
        if (caught.code === 'commander.unknownCommand') {
            const name = /unknown command '([^']+)'/.exec(caught.message)?.[1] ?? ''
            // The name comes from the command line, so only RENAMED's own keys count, never `constructor`.
            const renamed = Object.hasOwn(RENAMED, name) ? RENAMED[name] : undefined
            if (renamed) {
                return new HogError(
                    'unknown_command',
                    `\`${name}\` is \`hog ${renamed.to}\` in hog.`,
                    renamed.hint,
                    EXIT_USAGE
                )
            }
            const [match] = nestedMatches(COMMANDS, name)
            const message = match ? `Unknown command '${name}'. Did you mean \`hog ${match}\`?` : sentence
            return new HogError(
                'unknown_command',
                message,
                'Run `hog --help` to see the available commands.',
                EXIT_USAGE
            )
        }
        const form = /option '(?:-\w, )?([^']+)' argument missing/.exec(caught.message)?.[1]
        if (caught.code === 'commander.optionMissingArgument' && form) {
            return new HogError(
                'usage_error',
                sentence,
                `Pass a value after the option, as in \`${form}\`.`,
                EXIT_USAGE
            )
        }
        return new HogError('usage_error', sentence, 'Run the command with --help to see its usage.', EXIT_USAGE)
    }
    return new HogError('internal_error', caught instanceof Error ? caught.message : String(caught))
}

function safeEnvFlag(env: Runtime['env'], names: readonly string[]): boolean {
    try {
        return envFlag(env, names) === true
    } catch {
        return false
    }
}

function httpStatus(error: HogError): number | undefined {
    if (error instanceof ApiError) {
        return error.status
    }
    const status = error.details?.http_status
    return typeof status === 'number' ? status : undefined
}

export async function run(argv: readonly string[], baseRuntime: Runtime): Promise<number> {
    if (argv[0] === COMPLETE_ARG) {
        // The word under the cursor stays as typed, so `whoami<Tab>` isn't expanded to `auth status`.
        const words = [...expandShortcut(argv.slice(1, -1)), ...argv.slice(-1)]
        baseRuntime.writeStdout(formatCompletions(complete(COMMANDS, SHORTCUTS, words)))
        return EXIT_SUCCESS
    }
    const runtime = baseRuntime
    const { format, noFail, tokens } = preParse(argv)
    const terminal = { isTTY: runtime.stdoutIsTTY, hasColors: runtime.stdoutHasColors, columns: runtime.stdoutColumns }
    const envFormat = GLOBAL_OPTIONS.output.choices.find((choice) => choice === runtime.env.HOG_OUTPUT)
    const mode = resolveMode(runtime.env, terminal, format ?? envFormat)
    const state: RunState = { exitCode: EXIT_SUCCESS }
    const program = createProgram(runtime, mode, state)
    if (argv.length === 0) {
        if (mode.format === 'json') {
            program.outputHelp()
        } else {
            runtime.writeStdout(overview(await Output.forBrand(runtime, mode, 'logo')))
        }
        return EXIT_SUCCESS
    }
    const commandIndex = tokens.find((token) => token.kind === 'positional')?.index
    // Not commander's --version, which would also catch a command that has its own --version.
    if (
        commandIndex === undefined &&
        tokens.some((token) => token.kind === 'option' && ['version', 'V'].includes(token.name))
    ) {
        // The installers and the release workflow set this, to check what ships next to hog before they keep it.
        if (runtime.env.HOG_CHECK_INSTALL) {
            const failure = await checkWorker(runtime).catch((error: unknown) => error)
            if (failure) {
                runtime.writeStderr(`${failure instanceof HogError ? `${failure.message} ${failure.hint}` : failure}\n`)
                return EXIT_FAILURE
            }
        }
        // Scripts read the version alone. The strip is only for a person at a terminal.
        const strip = (await Output.forBrand(runtime, mode, 'strip')).strip()
        runtime.writeStdout(strip ? `${strip} hog ${VERSION}\n` : `${VERSION}\n`)
        return EXIT_SUCCESS
    }
    const isHelp = commandIndex !== undefined && argv[commandIndex] === 'help'
    const args = expandShortcut(
        isHelp ? [...argv.slice(0, commandIndex), ...argv.slice(commandIndex + 1), '--help'] : argv
    )
    let exitCode: number
    let failure: HogError | undefined
    try {
        await program.parseAsync(args, { from: 'user' })
        // --no-fail also covers a result that reports a problem, like a failed push or a stale SDK.
        exitCode = state.noFail && UNFINISHED_CODES.has(state.exitCode) ? EXIT_SUCCESS : state.exitCode
    } catch (caught) {
        if (caught instanceof CommanderError && caught.exitCode === EXIT_SUCCESS) {
            return EXIT_SUCCESS
        }
        failure = toHogError(caught)
        new Output(runtime, mode).error(failure)
        const ignore = state.noFail ?? (noFail || safeEnvFlag(runtime.env, GLOBAL_OPTIONS.noFail.env))
        exitCode = ignore && UNFINISHED_CODES.has(failure.exitCode) ? EXIT_SUCCESS : failure.exitCode
    }

    return exitCode
}

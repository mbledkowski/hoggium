# hog

`hog` is the Hoggium command line. Read [README.md](README.md) for what it does and how to run it.

## Layout

| Path                  | Holds                                                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/commands/`       | One file per command. `index.ts` is the command tree; `shortcuts.ts` gives group commands top-level names (for example `hog whoami` -> `hog auth status`). |
| `src/core/`           | Shared command definitions, context/global options, output, agent detection, errors, runtime, manifest.                                                    |
| `src/posthog/`        | Hoggium API client, list pagination helpers, credentials.                                                                                                  |
| `src/ci/`             | CI setup; `providers/registry.ts` lists OIDC-token providers.                                                                                              |
| `src/error-tracking/` | Symbol upload: discovery, releases, git, upload protocol, `worker.ts` (starts hog-worker), `run.ts` (inject/upload steps).                                 |
| `src/setup/`          | `hog setup`: steps, per-folder state in `~/.posthog/setup/`, AGENTS.md note, product table.                                                                |
| `src/endpoints/`      | Endpoint YAML files, compare with Hoggium, push/pull plans.                                                                                                |
| `src/updates/`        | `hog upgrade` and update check (release manifest, install method, version rules, daily cache, setup gate).                                                 |
| `src/brand/`          | Terminal brand colors/strip/spinner/logo and terminal background detection.                                                                                |
| `worker/`             | Rust `hog-worker` for `hog error-tracking` file work; `src/main.rs` top comment describes every request.                                                   |
| `release/`            | Release scripts (`install.sh`, `install.ps1`, npm launcher). README.md "Releases" has the flow.                                                            |
| `test/parity/`        | Goldens recorded from posthog-cli and tests that hold hog to them. Read its README before changing upload behavior.                                        |
| `evals/`              | Agent evals for `hog setup`/`hog skills` in StuntHog.                                                                                                      |
| `src/cli.ts`          | Builds/runs commander program, maps errors to exit codes.                                                                                                  |
| `src/testing.ts`      | `runHog` and fake runtime for tests.                                                                                                                       |

Import across folders with `@/` (`src/`), as in `import { defineCommand } from '@/core/command'`. Use `./` only inside the same folder.

## Add a command

1. Write `src/commands/<group>/<name>.ts` with `defineCommand` (use `defineGroup` for siblings).
2. Add it to `src/commands/index.ts`.
3. Add cases to `src/commands/<group>/<group>.test.ts` with `runHog`.

```ts
export default defineCommand({
  description: 'List the feature flags in your project',
  args: { search: { description: 'Only show flags whose key contains this text', optional: true } },
  options: {
    limit: {
      type: 'string',
      placeholder: 'count',
      parse: parseLimit,
      description: 'How many flags to show, up to 1000',
    },
    offset: { type: 'string', placeholder: 'count', parse: parseOffset, description: 'How many flags to skip' },
  },
  scopes: ['feature_flag:read'],
  async run({ args, options, ctx }) {
    const page = await getPage(
      await ctx.posthog(),
      `feature_flags/?${new URLSearchParams({ search: args.search ?? '', limit: String(options.limit ?? 100), offset: String(options.offset ?? 0) })}`,
      Flag
    )
    return { flags: page.results, nextOffset: nextOffset(page) }
  },
  human({ result, out }) {
    out.table(
      ['key', 'active'],
      result.flags.map((f) => [f.key, f.active])
    )
    if (result.nextOffset !== null)
      out.notes({
        notes: [`Run ${out.style(`hog flags list --offset ${result.nextOffset}`, 'bold')} for the next page.`],
      })
  },
  agent({ result, out }) {
    out.json(result)
  },
})
```

## Rules

- `run` returns data and never prints. `human` is for terminal output; `agent` is for agents/pipes/`-o json`. Without them, people get indented JSON and agents get one JSON line.
- Human output: result, then side effects, then notes. Use `out.report` for mutating commands (worked/changed first; warnings/tips/next steps last). Data commands print data first, then `out.notes` for hints/warnings.
- Agent output is JSON only on stdout, no color/prose. Row data is one JSON object carrying metadata needed to read it (columns/types, truncation/next offset). Keep rows as arrays beside columns when names can repeat. Use `out.jsonLines` only for self-describing items.
- Never read a whole Hoggium list. List commands read one page per run with `getPage` (`src/posthog/pagination.ts`), take `--limit` and the endpoint's page selector (`--offset` etc.), name the next-page command in human output, and return next offset in agent output. Use `findNamed` for specific items. Only whole-list commands (for example `hog endpoints pull --all`) use `readAll`. Both stop at `MAX_PAGES`.
- `out.table` colors by kind and fits terminal width; pass `kind` when API declares column types.
- Failures throw `HogError` with stable `code` and a `hint` naming the next step. `cli.ts` renders text/JSON on stderr. Do not catch errors to print them.
- Ask questions only through `ctx.prompts` (undefined for agents/pipes/`-o json`). Commands that need an answer must take an option or fail with a hint naming it. Never block an agent on a person: split into a call that returns at once and one that finishes it (like `hog auth login` / `--wait`). Use `runApproval`/`resumeApproval` (`src/core/approval.ts`) for browser approvals.
- `exitCode` is for non-failure branchable results (for example `hog query check` errors, `EXIT_PENDING` for resumable query runs). Exit code says who acts next: `EXIT_NEEDS_PERSON` (3) when a person must act (missing login/scope/approval link); `EXIT_USAGE` (2) for input an agent can pass as an option.
- `--raw` is global (prints `run` result as JSON, skips views). Commands with trimmed views (for example `hog query run`) keep the whole answer in result and return it from `raw`. No per-command `--raw`/`--debug` flags.
- An arg with `stdin: true` reads stdin on `-` and fails when empty. `hog commands` tells agents which args accept it.
- Parse boundary data (flags, env vars, files, keychain, Hoggium answers) into typed zod values at the boundary; do not check-then-pass strings. Branded values (`Host`, `ProjectId`, token kinds) come only from their factories. Semgrep blocks `JSON.parse` outside `src/core/json.ts` and brand casts outside the defining module.
- Commands reach outside world only through `ctx` (`ctx.posthog()`, `ctx.runtime`); no direct `process`/`fetch`.
- Import heavy dependencies inside `run` with `await import()`.
- Declare `scopes`.
- `hog error-tracking` must upload the same bytes/content hashes/requests as posthog-cli. Changes reaching upload keep `test/parity/` green; new artifact types/flags that posthog-cli has add parity scenarios recorded from posthog-cli. posthog-cli is frozen.
- hog-worker does file work for `inject`, `clone`, `upload`, `process` (read/rewrite bundles/maps, parse mappings/binaries, write symbol sets). hog keeps flags/ignore globs/releases/HTTP/output. Put build-output read/write changes in `worker/`, not TypeScript.
- Worker request/answer changes raise `PROTOCOL` in `worker/src/main.rs` and `WORKER_PROTOCOL` in `src/error-tracking/worker.ts` together, and update the top comment in `main.rs`.
- Crates in `worker/Cargo.toml` that decide a written byte are pinned with `=` to `cli/Cargo.lock` versions; `test/parity/worker-pins.test.ts` enforces it.
- hog starts only the `hog-worker` next to its own binary (never from `PATH`). Source runs use the one built by `pnpm --filter hog build:worker`.
- Code under `src/error-tracking/` uses real `node:fs` folders/files in tests (temp folders), not `ctx.runtime` files.
- Every user-facing string follows `/writing-user-facing-copy`: sentence case, no em dashes.

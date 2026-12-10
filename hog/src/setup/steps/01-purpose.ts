import { EXIT_USAGE, HogError } from '@/core/errors'
import { DEFAULT_HOST, type Host } from '@/posthog/host'
import { fallbackHost, readSettings } from '@/posthog/settings'

import { PRODUCT_IDS, productLabel, type ProductId } from '../products'
import type { SetupInput } from '../result'
import type { SetupRun, Step } from '../setup-run'
import { SETUP_COMMAND } from '../state'

const QUESTION = 'What do you want to use Hoggium for?'
const COMMAND = `${SETUP_COMMAND} --reason "<what the project uses Hoggium for>" --products <id,id>`

function instructions(host: string): string {
    return [
        "Don't ask the user what Hoggium is for. Work it out from the conversation and the code.",
        `Run \`${COMMAND}\` with a short reason and the matching products in \`context.products\`.`,
        'If nothing points to a product, pass `--products product-analytics`.',
        host,
    ]
        .filter(Boolean)
        .join(' ')
}

function hostInstructions(named: Host | undefined, lastLogin: Host | undefined): string {
    if (named !== undefined) {
        return ''
    }
    return lastLogin === undefined
        ? `hog logs in to ${DEFAULT_HOST} unless you pass \`--host <url>\` for the instance the user runs. Pass it only once the user has named their instance.`
        : `hog logs in to ${lastLogin}, where the user last logged in with hog, unless you pass \`--host <url>\` for another instance.`
}

type Answers = Pick<SetupInput, 'reason' | 'products'>

// A person at the terminal answers what the options left out.
async function askAtTerminal(run: SetupRun, given: Answers): Promise<Answers> {
    const prompts = run.input.next ? run.ctx.prompts : undefined
    if (!prompts) {
        return given
    }

    const reason =
        given.reason ??
        (await prompts.text(QUESTION, {
            help: 'Your answer stays on this machine.',
            validate: (value) => (value.trim() ? undefined : 'Write a few words about it.'),
        }))

    const products = await run.products()
    const picked =
        given.products ??
        (await prompts.multiselect<ProductId>(
            'Which Hoggium products do you want to start with?',
            products.map(({ id, label, description }) => ({ value: id, label, hint: description })),
            { help: 'Press Space to select a product and Enter to continue.' }
        ))

    return { reason, products: picked }
}

export const purpose: Step = {
    isDone: async (run) => run.state !== undefined,

    summary: (run) => {
        const picked = (run.state?.products ?? []).map(productLabel)
        return picked.length > 0 ? `Picked ${picked.join(', ')}` : 'Said what Hoggium is for'
    },

    async advance(run) {
        const { ctx, input } = run
        const named = await run.namedHost()
        const lastLogin = named === undefined ? fallbackHost(await readSettings(ctx.runtime)) : undefined
        const given = { reason: input.reason, products: input.products }
        const { reason, products } = await askAtTerminal(run, given)

        if (reason === undefined || products === undefined) {
            if (Object.values(given).some((answer) => answer !== undefined)) {
                const missing = reason === undefined ? '--reason' : '--products'
                throw new HogError(
                    'setup_needs_answers',
                    `Pass ${missing} too.`,
                    `Run \`${COMMAND}\` with both. Product IDs: ${PRODUCT_IDS.join(', ')}.`,
                    EXIT_USAGE
                )
            }

            run.context.products = await run.productsContext()
            if (lastLogin !== undefined) {
                run.context.lastLoginHost = lastLogin
            }
            return {
                code: 'setup_needs_answers',
                next: {
                    kind: 'run',
                    command: COMMAND,
                    instructions: instructions(hostInstructions(named, lastLogin)),
                },
            }
        }

        const host = named ?? lastLogin ?? DEFAULT_HOST
        const hostPicked = named !== undefined ? undefined : lastLogin === undefined ? 'default' : 'last_login'
        run.state = {
            folder: run.scope.folder,
            startedAt: ctx.runtime.now(),
            reason,
            products,
            host,
            hostPicked,
            reads: [],
            completed: [],
        }

        await run.complete('purpose')

        return undefined
    },
}

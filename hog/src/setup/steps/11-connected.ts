import { runNext, type Step } from '../setup-run'
import { SETUP_COMMAND } from '../state'

export const connected: Step = {
    summary: () => 'Wrote the final Hoggium section to `AGENTS.md`',

    async advance(run) {
        const { state } = run
        if (!run.input.next) {
            return runNext(
                'setup_connect_pending',
                `Run \`${SETUP_COMMAND}\` to finish setup and list the Hoggium commands in \`AGENTS.md\`.`
            )
        }

        await run.writeFinalBlock(state?.products ?? [])

        await run.complete('connected')

        return undefined
    },
}

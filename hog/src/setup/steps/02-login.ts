import {
    pendingResult,
    refuseInCi,
    resumeApproval,
    reusablePending,
    runApproval,
    type ApprovalFlow,
    type ApprovalResult,
    type PendingResult,
} from '@/core/approval'
import type { Context } from '@/core/context'
import { EXIT_NEEDS_PERSON, EXIT_USAGE, HogError } from '@/core/errors'
import type { AccessKey } from '@/posthog/access-key'
import { CI_CREDENTIALS_HINT } from '@/posthog/credentials'
import { LOGIN_SCOPES, type PendingLogin } from '@/posthog/device-auth'
import { DEFAULT_HOST, sameHost, type Host } from '@/posthog/host'
import type { ProjectId } from '@/posthog/ids'
import { finishLogin } from '@/posthog/login/finish'
import { loginFlow, saveLogin } from '@/posthog/login/flow'
import type { OAuthLogin } from '@/posthog/oauth'

import type { Stop } from '../result'
import { runNext, type SetupRun, type Step } from '../setup-run'
import { SETUP_COMMAND, updateState, type SetupState } from '../state'

function hostNote(host: Host, picked: SetupState['hostPicked'], named: boolean): string {
    if (named || picked === undefined) {
        return ''
    }

    const where = picked === 'default' ? '' : ', where you last logged in'
    const alternative = host === DEFAULT_HOST ? '' : ` If this isn't the instance you run, tell me and I'll use ${DEFAULT_HOST} instead.`
    return `This logs in to ${host}${where}.${alternative}`
}

function userMessage(url: string, code: string | null, project: string, host: string): string {
    return [
        `To connect this app to Hoggium, open this link${code ? ` and approve the code ${code}` : ''}:`,
        url,
        "If you don't have an account yet, you can sign up on that page first.",
        project,
        host,
        "I'll carry on as soon as you approve it.",
    ]
        .filter(Boolean)
        .join('\n')
}

// An agent's tool call times out after a few minutes, so one `hog setup` waits this long at most and
// returns the same link for the agent to wait on again.
const AGENT_WAIT_MS = 90_000

// How long an agent keeps calling `hog setup` for one link before it hands the turn back to the person.
const KEEP_WAITING_MINUTES = 10

function waitingStop(pending: PendingResult, projectId: ProjectId | undefined, host: string): Stop {
    const { url, code, expiresAt, next } = pending
    const project = projectId === undefined ? '' : `Pick project ${projectId} on that page.`
    const switchTo = host
        ? ` If they name a different instance, run \`${SETUP_COMMAND} --host <url>\` and send the new message.`
        : ''

    return {
        code: 'setup_login_pending',
        next: {
            kind: 'wait',
            command: next,
            url,
            code,
            expiresAt,
            message: userMessage(url, code, project, host),
            instructions: `Send the user \`next.message\` as it is, with the full link, in a message they see now. Then run \`${SETUP_COMMAND}\` without waiting for a reply: it waits for the approval. While it returns this same link, run it again, for up to ${KEEP_WAITING_MINUTES} minutes. If they still haven't approved by then, end your turn and ask them to tell you once they have.${switchTo}`,
        },
    }
}

const REJECTED_HINT = `Don't install Hoggium without the login, and don't write a placeholder token. Tell the user the login was rejected in the browser, so Hoggium isn't set up, and that \`${SETUP_COMMAND}\` gives them a new link when they want to try again. Then end your turn.`

// An agent's first call gets the link, and its next call waits for that link. A person at the
// terminal waits in `runApproval`.
async function approve(
    ctx: Context,
    flow: ApprovalFlow<PendingLogin, OAuthLogin>
): Promise<ApprovalResult<OAuthLogin>> {
    const pending = ctx.prompts ? undefined : await reusablePending(ctx.runtime, flow, 0)
    if (!pending) {
        return runApproval(ctx, flow)
    }

    try {
        const { value } = await resumeApproval(ctx, { ...flow, maxWaitMs: AGENT_WAIT_MS })
        return { status: 'approved', value }
    } catch (error) {
        if (error instanceof HogError && error.code === 'login_still_pending') {
            return pendingResult(flow, pending)
        }
        if (error instanceof HogError && error.code === 'login_rejected') {
            throw new HogError(
                'setup_login_rejected',
                'The login was rejected in the browser.',
                REJECTED_HINT,
                EXIT_NEEDS_PERSON
            )
        }
        throw error
    }
}

// posthog.json comes with the repository, so a login to another project must not rename its project.
async function checkProject(run: SetupRun, key: AccessKey, expected: ProjectId | undefined): Promise<void> {
    if (expected === undefined || expected === key.projectId) {
        return
    }

    // The login works for its own project, so it stays saved.
    await saveLogin(run.ctx.runtime, key)
    throw new HogError(
        'setup_project_mismatch',
        `You approved project ${key.projectId}, but this folder uses project ${expected}.`,
        `Run \`${SETUP_COMMAND}\` and pick project ${expected} on the approval page. To set up project ${key.projectId} instead, first change \`"projectId"\` in \`posthog.json\` or \`HOG_PROJECT_ID\`.`,
        EXIT_USAGE
    )
}
// While a login is pending, the user may name a different instance with --host or HOG_HOST.
// Persist it, so a plain next `hog setup` resumes the same host instead of the one the
// purpose step picked, and clear hostPicked so the login note doesn't offer the old host.
async function switchHost(run: SetupRun): Promise<void> {
    const explicit = run.ctx.globals.host
    const current = run.state?.host
    if (explicit === undefined || current === undefined || sameHost(explicit, current)) {
        return
    }

    run.state = await updateState(run.ctx, run.scope, (state) =>
        state ? { ...state, host: explicit, hostPicked: undefined } : state
    )
}

export const login: Step = {
    isDone: async (run) => (await run.login()) !== undefined,

    summary: async (run) => {
        const { host, projectId } = await run.requireLogin()
        return `Logged in to ${host}, project ${projectId}`
    },

    async advance(run) {
        const { ctx } = run
        await switchHost(run)
        const named = (await run.namedHost()) !== undefined
        const { host, projectId } = await run.target()
        const hostLine = hostNote(host, run.state?.hostPicked, named)
        const identity = { command: SETUP_COMMAND, resume: SETUP_COMMAND, pendingName: run.scope.pendingName }
        const flow = loginFlow(ctx.runtime, host, LOGIN_SCOPES, { identity })

        if (!run.input.next) {
            const pending = await reusablePending(ctx.runtime, flow)
            return pending
                ? waitingStop(pendingResult(flow, pending), projectId, hostLine)
                : runNext(
                      'setup_login_needed',
                      `Run \`${SETUP_COMMAND}\` to get a login link for ${host}, then send the user the message it returns.`
                  )
        }

        refuseInCi(ctx, SETUP_COMMAND, CI_CREDENTIALS_HINT)
        const approval = await approve(ctx, flow)
        if (approval.status === 'pending') {
            return waitingStop(approval, projectId, hostLine)
        }

        await checkProject(run, approval.value, projectId)
        const { config } = await finishLogin(ctx, approval.value)
        if (config.status === 'failed') {
            // Commands here pick the login from posthog.json, so setup can't go on without it.
            throw new HogError(
                'setup_config_unwritable',
                `You're logged in, but hog couldn't write ${config.path}: ${config.error ?? 'unknown error'}`,
                `Make ${run.scope.folder} writable, or add \`"host": "${host}"\` and \`"projectId": ${approval.value.projectId}\` to \`posthog.json\`. Then run \`${SETUP_COMMAND}\`.`
            )
        }

        await run.complete('login')
        return undefined
    },
}

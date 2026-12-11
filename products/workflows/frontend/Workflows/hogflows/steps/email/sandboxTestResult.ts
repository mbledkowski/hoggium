import { LemonBannerProps } from 'lib/lemon-ui/LemonBanner'

import type { HogflowTestResult } from '../types'

export type SandboxTestStatus = 'accepted' | 'skipped' | 'failed' | 'pending'

export interface SandboxTestOutcome {
    status: SandboxTestStatus
    reason?: string
    mocked?: boolean
}

const STATUSES: readonly string[] = ['accepted', 'skipped', 'failed', 'pending']

const REASONS: Record<string, string> = {
    not_member: 'The Hoggium test sender only delivers to verified members of your organization.',
    ambiguous_member: 'More than one member uses this address, so the Hoggium test sender skipped it.',
    organization_blocked: 'The Hoggium test sender is turned off for your organization.',
    team_not_found: "This project couldn't be found.",
    authorization_unavailable: "Couldn't check the recipient.",
    pause_state_unavailable: "Couldn't check whether the Hoggium test sender is available.",
    tenant_paused: 'The Hoggium test sender is paused for this project.',
    sending_suspended:
        'Email sending is suspended for this project. Contact your instance administrator to get sending re-enabled.',
    sending_paused: 'Email sending is paused for this workflow. Resume sending, then send the test again.',
    suspension_state_unavailable: "Couldn't check whether this project can send email.",
    daily_cap_reached: "This project reached today's Hoggium test sender limit.",
    cap_storage_unavailable: "Couldn't check today's Hoggium test sender limit.",
    suppressed: 'This address bounced or marked an earlier email as spam.',
    opted_out: 'The recipient opted out of this message category.',
    frequency_capped: 'The recipient already received the most emails allowed for now.',
    invalid_recipient: "The recipient address isn't a valid email address.",
    sandbox_not_provisioned:
        "The Hoggium test sender isn't set up for this project yet. Save this workflow, then send the test again. If it keeps happening, contact your instance administrator.",
    sending_disabled: 'The Hoggium test sender is turned off.',
    render_failed: "The email couldn't be rendered. Check the subject and content for template errors.",
    retries_exhausted: 'Sending kept failing, so it stopped retrying.',
    ses_throttled: 'The email service is busy.',
    ses_transient: 'The email service had a temporary problem.',
    ses_rejected: 'The email service rejected this email.',
    ses_outcome_unknown:
        "The email service didn't say whether it sent the email. Check the recipient's inbox before you send the test again.",
    sandbox_worker_unavailable: "The Hoggium test sender couldn't be reached.",
    sandbox_worker_unreachable: "The Hoggium test sender couldn't be reached.",
    send_rate_limited: 'Too many emails are being sent right now. Send the test again in a moment.',
    unsupported_action_id: "The Hoggium test sender can't send from this step. Delete the step and add it again.",
}

export function sandboxTestOutcome(result: HogflowTestResult | null): SandboxTestOutcome | null {
    const execResult = result?.execResult as Record<string, unknown> | null | undefined
    if (!execResult || typeof execResult.status !== 'string' || !STATUSES.includes(execResult.status)) {
        return null
    }
    return {
        status: execResult.status as SandboxTestStatus,
        ...(typeof execResult.reason === 'string' ? { reason: execResult.reason } : {}),
        ...(result?.mocked ? { mocked: true } : {}),
    }
}

export function sandboxTestBanner({ status, reason, mocked }: SandboxTestOutcome): LemonBannerProps {
    const explanation = reason ? (REASONS[reason] ?? `Reason: ${reason}.`) : null
    const sentence = (...parts: (string | null)[]): string => parts.filter(Boolean).join(' ')
    switch (status) {
        case 'accepted':
            return mocked
                ? {
                      type: 'success',
                      children:
                          'Test passed without sending. Turn on real HTTP requests to send from the Hoggium test sender.',
                  }
                : { type: 'success', children: 'Sent from the Hoggium test sender.' }
        case 'pending':
            return { type: 'warning', children: sentence('Not sent yet.', explanation, 'Try again in a few minutes.') }
        case 'skipped':
            return { type: 'warning', children: sentence('Not sent.', explanation) }
        case 'failed':
            if (reason === 'ses_outcome_unknown') {
                return { type: 'warning', children: sentence("Couldn't confirm the send.", explanation) }
            }
            return { type: 'error', children: sentence("Couldn't send.", explanation ?? 'Try again later.') }
    }
}

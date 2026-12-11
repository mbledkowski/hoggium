import posthog from 'posthog-js'

import { IconCopy } from '@posthog/icons'
import { LemonButton } from '@posthog/lemon-ui'

import { copyToClipboard } from 'lib/utils/copyToClipboard'

import { SendFromCodeSurface } from './firstCodeSendLogic'
import { sendFromCodePrompt } from './sendFromCodePrompt'
import { useSendFromCodeTarget } from './useSendFromCodeTarget'

export function SendFromCodeAgentPrompt({
    from,
    templateKey,
    surface,
}: {
    from: string | null
    templateKey?: string
    surface: SendFromCodeSurface | 'code_email'
}): JSX.Element {
    const { projectToken, ...target } = useSendFromCodeTarget()

    return (
        <div className="flex flex-col gap-2 min-w-0" data-attr="send-from-code-agent-prompt">
            <p className="m-0 text-sm text-secondary">
                Paste the prompt into Claude Code, Cursor or another coding agent. It finds where the email belongs in
                your server code, installs the SDK, adds the send, and tells you how to try it.
            </p>
            <LemonButton
                type="primary"
                className="self-start"
                icon={<IconCopy />}
                data-attr="send-from-code-copy-agent-prompt"
                disabledReason={projectToken ? undefined : 'Loading your project'}
                onClick={() => {
                    if (!projectToken) {
                        return
                    }
                    void copyToClipboard(
                        sendFromCodePrompt({ ...target, projectToken, from, templateKey }),
                        'prompt'
                    ).then((copied) => {
                        if (copied) {
                            // pinned: analytics event name
                            posthog.capture('transactional email agent prompt copied', { surface })
                        }
                    })
                }}
            >
                {templateKey ? 'Copy prompt to send this email' : 'Copy prompt for your agent'}
            </LemonButton>
        </div>
    )
}

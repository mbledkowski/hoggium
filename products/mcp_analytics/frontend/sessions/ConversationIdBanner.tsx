import { useActions, useValues } from 'kea'

import { IconListTree } from '@posthog/icons'

import { FixWithAgentButton } from '../components/FixWithAgentButton'
import { ActivityCard } from '../earlyData/ActivityCard'
import { INSTRUMENTATION_FIXES } from '../instrumentationFixes'
import { mcpSessionsLogic } from './mcpSessionsLogic'

function SessionsIcon(): JSX.Element {
    return (
        <span className="flex size-10 items-center justify-center rounded-md bg-fill-secondary text-secondary">
            <IconListTree className="size-5" />
        </span>
    )
}

export function ConversationIdBanner(): JSX.Element | null {
    const { showConversationIdBanner } = useValues(mcpSessionsLogic)
    const { dismissConversationIdBanner } = useActions(mcpSessionsLogic)

    if (!showConversationIdBanner) {
        return null
    }
    const fix = INSTRUMENTATION_FIXES.sessions
    return (
        <ActivityCard
            illustration={SessionsIcon}
            title="Group tool calls into sessions"
            description="Almost every session holds a single tool call, which is typical for stateless servers. Conversation IDs stitch the calls of one conversation together."
            primaryControl={<FixWithAgentButton fix={fix} dataAttr="mcp-sessions-conversation-id-fix" />}
            secondaryAction={{
                label: 'Docs',
                to: fix.docsUrl,
                targetBlank: true,
                dataAttr: 'mcp-sessions-conversation-id-docs',
            }}
            onDismiss={dismissConversationIdBanner}
        />
    )
}

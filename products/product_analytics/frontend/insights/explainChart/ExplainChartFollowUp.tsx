import { Button } from '@hoggium/quill'
import { useValues } from 'kea'

import { IconMessage } from '@posthog/icons'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'

export function ExplainChartFollowUp({ onClick }: { onClick: () => void }): JSX.Element {
    const { aiChatBackendAvailable } = useValues(aiShellLogic)
    return (
        <Button
            variant="outline"
            size="sm"
            onClick={onClick}
            data-attr="explain-chart-ask-follow-up"
            disabledReason={aiChatBackendAvailable ? undefined : AI_CHAT_UNAVAILABLE_REASON}
        >
            <IconMessage />
            Ask Hoggium AI a follow-up
        </Button>
    )
}

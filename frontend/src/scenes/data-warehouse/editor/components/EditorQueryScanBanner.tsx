import { useValues } from 'kea'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'
import { openAiPrompt } from '~/layout/ai/openAiPrompt'
import { dataNodeLogic } from '~/queries/nodes/DataNode/dataNodeLogic'
import { QueryScanBanner } from '~/queries/nodes/DataNode/QueryScanBanner'

export function EditorQueryScanBanner(): JSX.Element | null {
    const { queryScan } = useValues(dataNodeLogic)
    const { aiChatBackendAvailable, aiChatRenderable } = useValues(aiShellLogic)

    // The editor registers the `execute_sql` tool with the current query, so the assistant reads the
    // query from there and writes its proposal back through the same tool.
    const askAssistant = (): void => {
        if (!queryScan?.assistantPrompt) {
            return
        }
        void openAiPrompt(queryScan.assistantPrompt)
    }

    return (
        <QueryScanBanner
            className="m-2"
            queryScan={queryScan}
            onFixWithAI={aiChatRenderable ? askAssistant : undefined}
            fixWithAIDisabledReason={aiChatBackendAvailable ? undefined : AI_CHAT_UNAVAILABLE_REASON}
        />
    )
}

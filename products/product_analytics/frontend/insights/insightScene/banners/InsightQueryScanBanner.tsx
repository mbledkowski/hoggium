import { useValues } from 'kea'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'
import { openAiPrompt } from '~/layout/ai/openAiPrompt'
import { DataNodeLogicProps, dataNodeLogic } from '~/queries/nodes/DataNode/dataNodeLogic'
import { QueryScanBanner } from '~/queries/nodes/DataNode/QueryScanBanner'
import { insightVizDataNodeKey } from '~/queries/nodes/InsightViz/insightVizKeys'
import { InsightLogicProps } from '~/types'

export function InsightQueryScanBanner({ insightProps }: { insightProps: InsightLogicProps }): JSX.Element {
    const { queryScan } = useValues(dataNodeLogic({ key: insightVizDataNodeKey(insightProps) } as DataNodeLogicProps))
    const { aiChatBackendAvailable } = useValues(aiShellLogic)

    const askAssistant = (): void => {
        if (!queryScan?.assistantPrompt) {
            return
        }
        void openAiPrompt(queryScan.assistantPrompt)
    }

    return (
        <QueryScanBanner
            queryScan={queryScan}
            onFixWithAI={askAssistant}
            fixWithAIDisabledReason={aiChatBackendAvailable ? undefined : AI_CHAT_UNAVAILABLE_REASON}
        />
    )
}

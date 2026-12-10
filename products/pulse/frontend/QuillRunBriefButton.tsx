import { Button } from '@hoggium/quill'
import { useActions, useValues } from 'kea'

import { preflightLogic } from 'lib/logic/preflightLogic'

import { BRIEF_ALREADY_GENERATING_MESSAGE, pulseLogic } from './pulseLogic'

export function QuillRunBriefButton(): JSX.Element {
    const { isGeneratingForSelectedConfig, generatedBriefLoading, selectedConfigId, dataProcessingAccepted } =
        useValues(pulseLogic)
    const { generateBrief } = useActions(pulseLogic)
    const { proprietaryFeaturesAvailable, proprietaryFeaturesDisabledReason } = useValues(preflightLogic)

    const disabledReason = !proprietaryFeaturesAvailable
        ? proprietaryFeaturesDisabledReason
        : !dataProcessingAccepted
          ? 'Approve AI data processing first'
          : isGeneratingForSelectedConfig && !generatedBriefLoading
            ? BRIEF_ALREADY_GENERATING_MESSAGE
            : undefined

    return (
        <Button
            variant="primary"
            loading={generatedBriefLoading}
            disabledReason={disabledReason}
            onClick={() => generateBrief({ configId: selectedConfigId })}
        >
            Run brief now
        </Button>
    )
}

import { useActions, useValues } from 'kea'

import { Button, Text } from '@hoggium/quill'

import { agentTranscriptSceneLogic } from '../scenes/agentTranscriptSceneLogic'
import { TranscriptHero } from './TranscriptHero'

export function TranscriptLoadError(): JSX.Element {
    const { submissionLoading } = useValues(agentTranscriptSceneLogic)
    const { loadSubmission } = useActions(agentTranscriptSceneLogic)

    return (
        <TranscriptHero
            title="Couldn't load your organization's transcript"
            data-attr="agent-transcript-load-error"
        >
            <Text variant="muted" render={<p className="m-0" />}>
                Check your connection, then try again.
            </Text>
            <Button
                variant="primary"
                loading={submissionLoading}
                onClick={loadSubmission}
                data-attr="agent-transcript-load-retry"
            >
                Try again
            </Button>
        </TranscriptHero>
    )
}

import { Button } from '@hoggium/quill'
import { useValues } from 'kea'

import { IconNotebook } from '@posthog/icons'

import { sessionRecordingDataCoordinatorLogic } from 'scenes/session-recordings/player/sessionRecordingDataCoordinatorLogic'
import { sessionRecordingPlayerLogic } from 'scenes/session-recordings/player/sessionRecordingPlayerLogic'

import { recordingScanBlock } from '../utils/scanEligibility'
import { useVisionSurfaceUnavailableReason } from '../utils/useVisionSurfaceShown'
import { QuillSummarizeButton } from './QuillSummarizeButton'

/** The summarize controls for the watch layouts, placed inside the title block's action row. */
export function QuillSummarizeRecordingBar(): JSX.Element | null {
    const { sessionRecordingId, logicProps, sessionPlayerMetaData } = useValues(sessionRecordingPlayerLogic)
    const { isNotFound, isRecordingDeleted } = useValues(sessionRecordingDataCoordinatorLogic(logicProps))
    const unavailableReason = useVisionSurfaceUnavailableReason()

    if (!sessionRecordingId || isNotFound || isRecordingDeleted) {
        return null
    }
    // The button mounts the logics that fetch observations and quota, which cannot answer on this installation.
    if (unavailableReason) {
        return (
            // Frozen: dashboards and selectors still find the bar under its old name.
            <div className="flex items-center gap-2 min-w-0" data-attr="vision-observations-dock">
                <Button variant="primary" disabledReason={unavailableReason} data-attr="vision-summarize-recording">
                    <IconNotebook />
                    <span className="truncate">Summarize this recording</span>
                </Button>
            </div>
        )
    }
    return (
        // Frozen: dashboards and selectors still find the bar under its old name.
        <div className="flex items-center gap-2 min-w-0" data-attr="vision-observations-dock">
            <QuillSummarizeButton
                sessionId={sessionRecordingId}
                scanBlock={recordingScanBlock(sessionPlayerMetaData)}
            />
        </div>
    )
}

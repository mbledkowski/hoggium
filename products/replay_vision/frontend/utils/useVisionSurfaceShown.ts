import { useValues } from 'kea'

import { preflightLogic, PROPRIETARY_FEATURE_UNAVAILABLE_REASON } from 'lib/logic/preflightLogic'
import {
    SessionRecordingPlayerMode,
    sessionRecordingPlayerLogic,
} from 'scenes/session-recordings/player/sessionRecordingPlayerLogic'

/**
 * Whether the player carries vision surfaces at all. Embedded, shared, and chromeless players never do,
 * so they render none, disabled or not.
 */
export function useVisionSurfaceShown(): boolean {
    const { logicProps } = useValues(sessionRecordingPlayerLogic)
    return (
        (logicProps.mode ?? SessionRecordingPlayerMode.Standard) === SessionRecordingPlayerMode.Standard &&
        !logicProps.noMeta &&
        !logicProps.noDock
    )
}

/**
 * Why this installation cannot run Replay vision, or undefined while it can. Covers self-hosted installs, where
 * the vision API refuses every request, and installs without the proprietary components. Entry points stay visible
 * with this reason; surfaces that fetch observations render nothing.
 */
export function useVisionSurfaceUnavailableReason(): string | undefined {
    const { isHobby, proprietaryFeaturesDisabledReason } = useValues(preflightLogic)
    return isHobby ? PROPRIETARY_FEATURE_UNAVAILABLE_REASON : proprietaryFeaturesDisabledReason
}

/** Whether this player's vision surfaces may fetch: it carries them and this installation can run them. */
export function useVisionSurfaceAvailable(): boolean {
    const shown = useVisionSurfaceShown()
    const unavailableReason = useVisionSurfaceUnavailableReason()
    return shown && !unavailableReason
}

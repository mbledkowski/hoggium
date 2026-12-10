import { useState } from 'react'

import { IconSparkles } from '@posthog/icons'
import { LemonButton, LemonDivider, LemonTag } from '@posthog/lemon-ui'
import { PostHogCaptureOnViewed } from '@posthog/react'

import { useVisionSurfaceUnavailableReason } from '../../utils/useVisionSurfaceShown'
import { REPLAY_FILTERS_ENTRY_POINT } from '../replayFiltersScannerLogic'
import type { ScannerHandoffFromFilters } from '../scannerHandoffFromFilters'
import { ReplayFiltersScannerButton } from './ReplayFiltersScannerButton'

/** The Replay vision entry point in the replay filters footer. */
export function ReplayFiltersScannerEntryPoint({ handoff }: { handoff: ScannerHandoffFromFilters }): JSX.Element {
    const unavailableReason = useVisionSurfaceUnavailableReason()
    // Rendering the real button mounts visionQuotaLogic, which fetches quota and billing on mount and
    // polls while billing sync is pending. Opening the filters must not pay for an unopened popover, and an
    // installation that cannot run vision must not fetch at all.
    const [opened, setOpened] = useState(false)

    return (
        <>
            {opened && !unavailableReason ? (
                <ReplayFiltersScannerButton handoff={handoff} openOnMount />
            ) : (
                <ReplayFiltersScannerPlaceholderButton
                    handoff={handoff}
                    unavailableReason={unavailableReason}
                    onOpen={() => setOpened(true)}
                />
            )}
            {/* Grouped away from the buttons that act on the filters themselves: this one leaves for another product. */}
            <LemonDivider vertical className="mx-1 self-stretch" />
        </>
    )
}

/** Same button, no scanner logic and no quota request. */
function ReplayFiltersScannerPlaceholderButton({
    handoff,
    unavailableReason,
    onOpen,
}: {
    handoff: ScannerHandoffFromFilters
    unavailableReason?: string
    onOpen: () => void
}): JSX.Element {
    const button = (
        <LemonButton
            type="secondary"
            size="small"
            icon={<IconSparkles className="text-ai" />}
            sideIcon={
                <LemonTag type="completion" size="small">
                    NEW
                </LemonTag>
            }
            // Frozen: autocapture and the filters story find the entry point by it.
            data-attr="replay-save-filters-as-scanner"
            disabledReason={unavailableReason}
            onClick={onOpen}
        >
            {handoff.narrowsSessions ? 'Have AI watch recordings like these' : 'Have AI watch new recordings'}
        </LemonButton>
    )
    // A disabled entry point cannot convert, so it stays out of the upsell funnel.
    if (unavailableReason) {
        return button
    }
    return (
        <PostHogCaptureOnViewed
            // Pinned: shared with the other Replay vision upsells, so one funnel compares every placement.
            name="replay_vision_upsell_shown"
            properties={{ placement: REPLAY_FILTERS_ENTRY_POINT, narrows_sessions: handoff.narrowsSessions }}
        >
            {button}
        </PostHogCaptureOnViewed>
    )
}

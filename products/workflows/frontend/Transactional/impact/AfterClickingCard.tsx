import { BindLogic, useMountedLogic, useValues } from 'kea'
import { LemonButton, LemonCard } from '@posthog/lemon-ui'

import { useFeatureFlag } from 'lib/hooks/useFeatureFlag'
import { urls } from 'scenes/urls'

import { ProductIntentContext, ProductKey } from '~/queries/schema/schema-general'

import { useVisionSurfaceUnavailableReason } from 'products/replay_vision/frontend/utils/useVisionSurfaceShown'

import { crossSellLinkProps } from '../../workflowsCrossSell'
import { AfterClickingNotice } from './AfterClickingNotice'
import { afterClickingScanLogic } from './afterClickingScanLogic'
import { AfterClickingScanPanel } from './AfterClickingScanPanel'
import { emailImpactLogic } from './emailImpactLogic'

export function AfterClickingCard(): JSX.Element | null {
    const impactLogic = useMountedLogic(emailImpactLogic)
    const { replayEnabled, days, linkTagging } = useValues(impactLogic)
    const replayVisionEnabled = useFeatureFlag('WORKFLOWS_EMAIL_IMPACT_REPLAY_VISION')
    const visionUnavailableReason = useVisionSurfaceUnavailableReason()

    if (replayEnabled && !replayVisionEnabled) {
        return null
    }

    let body: JSX.Element
    if (visionUnavailableReason) {
        body = replayEnabled ? (
            <AfterClickingNotice title="Ask Replay vision about these sessions">
                <span className="text-secondary text-sm">{visionUnavailableReason}</span>
                <LemonButton
                    type="primary"
                    size="small"
                    disabledReason={visionUnavailableReason}
                    data-attr="email-impact-scan"
                >
                    Scan sessions
                </LemonButton>
            </AfterClickingNotice>
        ) : (
            <AfterClickingNotice title="Replay vision is unavailable">
                <span className="text-secondary text-sm">
                    Replay vision watches the sessions this email starts and groups what people did.
                </span>
                <span className="text-secondary text-sm">{visionUnavailableReason}</span>
            </AfterClickingNotice>
        )
    } else if (replayEnabled) {
        body = (
            <BindLogic logic={afterClickingScanLogic} props={{ ...impactLogic.props, days, linkTagging }}>
                <AfterClickingScanPanel />
            </BindLogic>
        )
    } else {
        body = (
            <AfterClickingNotice title="Session replay is off">
                <span className="text-secondary text-sm">
                    Replay vision will watch the sessions this email starts and group what people did. It needs session
                    replay to record those sessions.
                </span>
                <LemonButton
                    type="secondary"
                    size="small"
                    to={urls.settings('project-replay', 'replay')}
                    {...crossSellLinkProps(
                        ProductKey.SESSION_REPLAY,
                        ProductIntentContext.WORKFLOW_EMAIL_IMPACT_TURN_ON_REPLAY
                    )}
                    data-attr="email-impact-turn-on-replay"
                >
                    Turn on session replay
                </LemonButton>
            </AfterClickingNotice>
        )
    }

    return (
        <LemonCard hoverEffect={false} className="flex flex-col gap-3 p-4">
            <h3 className="m-0 text-base font-semibold">What people did after clicking</h3>
            {body}
        </LemonCard>
    )
}

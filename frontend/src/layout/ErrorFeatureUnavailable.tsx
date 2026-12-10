import { useValues } from 'kea'

import { FeatureUnavailable } from 'lib/components/FeatureUnavailable/FeatureUnavailable'
import { identifierToHuman } from 'lib/utils/strings'
import { sceneLogic } from 'scenes/sceneLogic'
import { getSceneUnavailableReason } from 'scenes/sceneUnavailable'

/** A scene whose product needs PostHog Cloud or the proprietary components, opened on an install without them. */
export function ErrorFeatureUnavailable(): JSX.Element | null {
    const { sceneId, sceneConfig } = useValues(sceneLogic)
    const reason = getSceneUnavailableReason(sceneId)
    if (!reason) {
        return null
    }
    return <FeatureUnavailable title={sceneConfig?.name ?? identifierToHuman(sceneId ?? '')} reason={reason} />
}

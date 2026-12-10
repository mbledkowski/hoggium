import { preflightLogic, PROPRIETARY_FEATURE_UNAVAILABLE_REASON } from 'lib/logic/preflightLogic'
import { registerSceneUnavailableReason } from 'lib/utils/accessControlUtils'
import { sceneConfigurations } from 'scenes/scenes'

/**
 * Why a scene cannot run on this installation, or undefined while it can or preflight has not loaded.
 * The scene's config names the cause: `cloudOnly` or `proprietaryOnly`.
 */
export function getSceneUnavailableReason(sceneId: string | null | undefined): string | undefined {
    const config = sceneId ? sceneConfigurations[sceneId] : undefined
    const { preflight, isHobby, proprietaryFeaturesDisabledReason } = preflightLogic.values
    if (!config || !preflight) {
        return undefined
    }
    if (config.cloudOnly && isHobby) {
        return PROPRIETARY_FEATURE_UNAVAILABLE_REASON
    }
    return config.proprietaryOnly ? proprietaryFeaturesDisabledReason : undefined
}

// sceneLogic imports this module at startup, which is what connects product navigation items to it.
registerSceneUnavailableReason(getSceneUnavailableReason)

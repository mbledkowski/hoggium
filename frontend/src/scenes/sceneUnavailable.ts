import { preflightLogic, PROPRIETARY_FEATURE_UNAVAILABLE_REASON } from 'lib/logic/preflightLogic'
import { registerSceneUnavailableReason } from 'lib/utils/accessControlUtils'
import { sceneConfigurations } from 'scenes/scenes'
import { Scene } from 'scenes/sceneTypes'

import { AI_CHAT_UNAVAILABLE_REASON } from '~/layout/ai/aiShellLogic'

/** Checks availability before the scene can mount its logic and start requests. */
export function getSceneUnavailableReason(sceneId: string | null | undefined): string | undefined {
    const config = sceneId ? sceneConfigurations[sceneId] : undefined
    // Navigation filters call this outside any mounted tree (tests, early boot): nothing is known yet then.
    const preflightValues = preflightLogic.findMounted()?.values
    if (!config || !preflightValues?.preflight) {
        return undefined
    }
    const { preflight, isHobby, proprietaryFeaturesDisabledReason } = preflightValues
    if (sceneId === Scene.Max && preflight.ai_chat_available === false) {
        return AI_CHAT_UNAVAILABLE_REASON
    }
    if (config.cloudOnly && isHobby) {
        return PROPRIETARY_FEATURE_UNAVAILABLE_REASON
    }
    return config.proprietaryOnly ? proprietaryFeaturesDisabledReason : undefined
}

// sceneLogic imports this module at startup, which is what connects product navigation items to it.
registerSceneUnavailableReason(getSceneUnavailableReason)

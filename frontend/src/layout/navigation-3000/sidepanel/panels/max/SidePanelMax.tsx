import { useValues } from 'kea'

import { useOnMountEffect } from 'lib/hooks/useOnMountEffect'
import { lazyWithRetry } from 'lib/utils/retryImport'
import { sidePanelMaxLogic } from 'scenes/max/maxLogic'

import { aiShellLogic } from '~/layout/ai/aiShellLogic'
import { MaxNotConfigured } from '~/layout/ai/MaxNotConfigured'

// Lazy so the side panel registry doesn't pull Max's thread graph (Query, message widgets)
// into the shell chunk. SidePanel already wraps panel content in a Suspense boundary.
const MaxInstance = lazyWithRetry(() => import('scenes/max/Max').then((m) => ({ default: m.MaxInstance })))

export function SidePanelMax({ header }: { header?: JSX.Element | null }): JSX.Element | null {
    const { aiChatBackendAvailable, aiChatRenderable } = useValues(aiShellLogic)

    // Closing the panel unmounts this tree, so hold the chat logic to keep the open chat and draft.
    useOnMountEffect(() => {
        if (aiChatBackendAvailable) {
            sidePanelMaxLogic()
        }
    })

    // Production builds omit the unavailable chat panel; development builds keep the placeholder.
    if (!aiChatBackendAvailable) {
        return aiChatRenderable ? <MaxNotConfigured /> : null
    }
    return <MaxInstance sidePanel header={header} />
}

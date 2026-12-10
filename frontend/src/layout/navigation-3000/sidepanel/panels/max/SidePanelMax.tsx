import { useValues } from 'kea'

import { useOnMountEffect } from 'lib/hooks/useOnMountEffect'
import { lazyWithRetry } from 'lib/utils/retryImport'
import { MaxNotConfigured } from 'scenes/max/components/MaxNotConfigured'
import { sidePanelMaxLogic } from 'scenes/max/maxLogic'

import { aiShellLogic } from '~/layout/ai/aiShellLogic'

// Lazy so the side panel registry doesn't pull Max's thread graph (Query, message widgets)
// into the shell chunk. SidePanel already wraps panel content in a Suspense boundary.
const MaxInstance = lazyWithRetry(() => import('scenes/max/Max').then((m) => ({ default: m.MaxInstance })))

export function SidePanelMax({ header }: { header?: JSX.Element | null }): JSX.Element | null {
    const { aiChatBackendAvailable } = useValues(aiShellLogic)

    // Closing the panel unmounts this tree, so hold the chat logic to keep the open chat and draft.
    useOnMountEffect(() => {
        if (aiChatBackendAvailable) {
            sidePanelMaxLogic()
        }
    })

    return aiChatBackendAvailable ? <MaxInstance sidePanel header={header} /> : <MaxNotConfigured />
}

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@hoggium/quill'
import { useValues } from 'kea'

import { IconLock } from '@posthog/icons'

import { useOnMountEffect } from 'lib/hooks/useOnMountEffect'
import { PhaiSidePanelChat } from 'scenes/max/components/PhaiSidePanelChat'
import { sidePanelMaxLogic } from 'scenes/max/maxLogic'

import { REPORT_AI_PANEL, SCOUT_AI_PANEL } from '~/layout/ai/aiPanelIds'
import { aiShellLogic } from '~/layout/ai/aiShellLogic'
import { MaxNotConfigured } from '~/layout/ai/MaxNotConfigured'
import { SidePanelMax } from '~/layout/navigation-3000/sidepanel/panels/max/SidePanelMax'
import { sidePanelStateLogic } from '~/layout/navigation-3000/sidepanel/sidePanelStateLogic'

export function TodayAiPanel(): JSX.Element | null {
    const { aiChatBackendAvailable, aiChatRenderable, isAiAvailable, effectivePhaiView } = useValues(aiShellLogic)
    const { selectedTabOptions } = useValues(sidePanelStateLogic)

    // Closing the panel unmounts this tree, so hold the chat logic to keep the open chat and draft.
    useOnMountEffect(() => {
        if (aiChatBackendAvailable) {
            sidePanelMaxLogic()
        }
    })

    if (!aiChatBackendAvailable) {
        // Production builds omit the unavailable chat panel; development builds keep the placeholder.
        return aiChatRenderable ? <MaxNotConfigured /> : null
    }

    if (!isAiAvailable) {
        return (
            <Empty className="flex-1">
                <EmptyHeader>
                    <EmptyMedia variant="icon">
                        <IconLock />
                    </EmptyMedia>
                    <EmptyTitle>Hoggium AI isn't set up yet</EmptyTitle>
                    <EmptyDescription>
                        Hoggium AI runs on your own LLM provider keys. Set <code>ANTHROPIC_API_KEY</code>
                        {effectivePhaiView === 'legacy' && (
                            <>
                                {' '}
                                and <code>OPENAI_API_KEY</code>
                            </>
                        )}{' '}
                        for this instance and restart Hoggium to start chatting.
                    </EmptyDescription>
                </EmptyHeader>
            </Empty>
        )
    }

    // The legacy chat, and the report and scout chats, keep their own panels until they move to the runner.
    if (
        effectivePhaiView === 'legacy' ||
        selectedTabOptions === REPORT_AI_PANEL ||
        selectedTabOptions === SCOUT_AI_PANEL
    ) {
        return <SidePanelMax header={null} />
    }

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <PhaiSidePanelChat />
        </div>
    )
}

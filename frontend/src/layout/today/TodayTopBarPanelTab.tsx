import { Button, Kbd, Tooltip, TooltipContent, TooltipTrigger, cn } from '@hoggium/quill'
import { useActions, useValues } from 'kea'
import { ComponentType, useState } from 'react'

import { IconChat, IconPulse, IconSparkles, IconSupport } from '@posthog/icons'

import { pluralize } from 'lib/utils/strings'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'
import { sidePanelNotificationsLogic } from '~/layout/navigation-3000/sidepanel/panels/activity/sidePanelNotificationsLogic'
import { sidePanelDiscussionLogic } from '~/layout/navigation-3000/sidepanel/panels/discussion/sidePanelDiscussionLogic'
import { SIDE_PANEL_TABS } from '~/layout/navigation-3000/sidepanel/sidePanelTabs'
import { SidePanelTab } from '~/types'

import { todayContextPanelLogic } from './todayContextPanelLogic'

// The top bar's own icons where the side panel's would read wrong at this size. Support also stays static because the
// side panel's icon reads the ticket logic for its unread count, and this bar renders on every page without live tickets.
// Discussion's side panel icon draws its count as a Lemon badge, so the bar says the count in the tooltip instead.
const TODAY_TAB_ICONS: Partial<Record<SidePanelTab, ComponentType>> = {
    [SidePanelTab.Max]: IconSparkles,
    [SidePanelTab.Support]: IconSupport,
    [SidePanelTab.Activity]: IconPulse,
    [SidePanelTab.Discussion]: IconChat,
}

const PRESSED_CLASS = 'aria-pressed:bg-[var(--fill-selected)] aria-pressed:text-foreground'
// Hoggium AI is the bar's main way in, so it names itself. The other tabs stay icons.
const AI_TAB_BUTTON = { variant: 'outline', size: 'default', className: PRESSED_CLASS } as const
const ICON_TAB_BUTTON = {
    variant: 'default',
    size: 'icon',
    className: cn(PRESSED_CLASS, 'text-muted-foreground hover:text-foreground'),
} as const

export function TodayTopBarPanelTab({ tab }: { tab: SidePanelTab }): JSX.Element | null {
    const { activeTab, docked, floatingOpen, launcherHintVisible } = useValues(todayContextPanelLogic)
    const { aiChatBackendAvailable, aiChatRenderable } = useValues(aiShellLogic)
    const { togglePanelTab, hideLauncherHint } = useActions(todayContextPanelLogic)
    const { unreadCount } = useValues(sidePanelNotificationsLogic)
    const { commentCount } = useValues(sidePanelDiscussionLogic)
    // Controlled, so Hoggium AI's tooltip can also point here after the user dismisses the floating button.
    const [hovered, setHovered] = useState(false)
    const isAi = tab === SidePanelTab.Max
    const aiUnavailable = isAi && !aiChatBackendAvailable
    // Production builds omit the unavailable Hoggium AI tab; development builds keep it disabled.
    if (isAi && !aiChatRenderable) {
        return null
    }
    const launcherHint = isAi && launcherHintVisible && aiChatBackendAvailable

    const { label: tabLabel } = SIDE_PANEL_TABS[tab]
    const Icon = TODAY_TAB_ICONS[tab] ?? SIDE_PANEL_TABS[tab].Icon
    const pressed = (docked || floatingOpen) && activeTab === tab
    const label = pressed ? `Close ${tabLabel}` : tabLabel
    const unread = tab === SidePanelTab.Activity ? unreadCount : 0
    const comments = tab === SidePanelTab.Discussion ? commentCount : 0
    const countLabel = unread > 0 ? `${unread} unread` : comments > 0 ? pluralize(comments, 'comment') : null

    return (
        // The unread dot sits beside the button, so it never shifts the button's centered icon.
        <span className="relative flex">
            <Tooltip
                disableHoverablePopup
                open={launcherHint || hovered}
                onOpenChange={(open) => {
                    setHovered(open)
                    if (!open && launcherHint) {
                        hideLauncherHint()
                    }
                }}
            >
                <TooltipTrigger
                    delay={0}
                    render={
                        <Button
                            {...(isAi ? AI_TAB_BUTTON : ICON_TAB_BUTTON)}
                            disabled={aiUnavailable}
                            aria-label={
                                aiUnavailable
                                    ? `${label}. ${AI_CHAT_UNAVAILABLE_REASON}`
                                    : countLabel
                                      ? `${label}, ${countLabel}`
                                      : label
                            }
                            aria-pressed={pressed}
                            onClick={() => togglePanelTab(tab)}
                            // pinned: the Hoggium AI button keeps the side panel button's data-attr
                            data-attr={
                                tab === SidePanelTab.Max ? 'today-top-bar-side-panel' : `today-top-bar-panel-tab-${tab}`
                            }
                        />
                    }
                >
                    <Icon className={isAi ? (aiUnavailable ? 'text-muted-foreground' : 'text-primary') : undefined} />
                    {isAi && tabLabel}
                </TooltipTrigger>
                <TooltipContent side="bottom" align="end">
                    {aiUnavailable ? (
                        AI_CHAT_UNAVAILABLE_REASON
                    ) : launcherHint ? (
                        "It's here when you need it"
                    ) : (
                        <>
                            {label}
                            {countLabel && <span className="opacity-70">{countLabel}</span>}
                            {isAi && <Kbd>]</Kbd>}
                        </>
                    )}
                </TooltipContent>
            </Tooltip>
            {unread > 0 && (
                <span
                    aria-hidden
                    className="pointer-events-none absolute top-0.5 right-0.5 size-2 rounded-full bg-primary"
                />
            )}
        </span>
    )
}

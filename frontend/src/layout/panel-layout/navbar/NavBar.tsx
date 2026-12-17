import { Tabs } from '@base-ui/react/tabs'
import { cva } from 'cva'
import { useActions, useMountedLogic, useValues } from 'kea'
import posthog from 'posthog-js'
import { memo, Suspense, useEffect, useRef } from 'react'

import { IconApps, IconChat, IconFolderOpen } from '@posthog/icons'

import { NewAccountMenu } from 'lib/components/Account/NewAccountMenu'
import { commandLogic } from 'lib/components/Command/commandLogic'
import { keyBinds } from 'lib/components/Shortcuts/shortcuts'
import { useShortcut } from 'lib/components/Shortcuts/useShortcut'
import { useFeatureFlag } from 'lib/hooks/useFeatureFlag'
import { ButtonPrimitive } from 'lib/ui/Button/ButtonPrimitives'
import { WrappingLoadingSkeleton } from 'lib/ui/WrappingLoadingSkeleton/WrappingLoadingSkeleton'
import { cn } from 'lib/utils/css-classes'
import { lazyWithRetry } from 'lib/utils/retryImport'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'
import { NavExperimentTab, panelLayoutLogic } from '~/layout/panel-layout/panelLayoutLogic'

import { NavSearchButton } from '../../../lib/components/NavSearchButton/NavSearchButton'
import { navigation3000Logic } from '../../navigation-3000/navigationLogic'
import { NavBarFooter } from './NavBarFooter'
import { NavBarResizeHandle } from './NavBarResizeHandle'
import { PanelLayoutPanels } from './PanelLayoutPanels'
import { navProductsTabLogic } from './tabs/navProductsTabLogic'
import { NavStarredProductsTree } from './tabs/NavStarredProductsTree'
import { NavTabFiles } from './tabs/NavTabFiles'
import { NavTabProducts } from './tabs/NavTabProducts'
const NavTabChat = lazyWithRetry(() => import('./tabs/NavTabChat').then((m) => ({ default: m.NavTabChat })))

const navBarStyles = cva({
    base: 'flex flex-col h-[calc(100dvh-var(--terminal-dock-height,0px))] min-h-0 bg-surface-tertiary z-[var(--z-layout-navbar)] relative border-r lg:border-r-transparent',
    variants: {
        isLayoutNavCollapsed: {
            true: 'w-[var(--project-navbar-width-collapsed)]',
            false: 'w-[var(--project-navbar-width)]',
        },
        isMobileLayout: {
            true: 'absolute top-0 bottom-0 left-0',
            false: '',
        },
    },
})

const TAB_CONFIG: { id: NavExperimentTab; label: string; icon: JSX.Element }[] = [
    { id: 'home', label: 'Apps', icon: <IconApps /> },
    { id: 'files', label: 'Files', icon: <IconFolderOpen /> },
    { id: 'chat', label: 'Chat', icon: <IconChat /> },
]

export const NavBar = memo(function NavBar(): JSX.Element {
    useMountedLogic(navProductsTabLogic)
    const containerRef = useRef<HTMLDivElement | null>(null)
    const {
        toggleLayoutNavCollapsed,
        setNavExperimentTab,
        showLayoutPanel,
        clearActivePanelIdentifier,
        setNavOverlayOpen,
    } = useActions(panelLayoutLogic)
    const {
        isLayoutPanelVisible,
        isLayoutNavCollapsed: isNavCollapsed,
        isNavOverlayOpen,
        navExperimentActiveTab: activeTab,
        visitedNavTabs,
    } = useValues(panelLayoutLogic)
    const { mobileLayout: isMobileLayout } = useValues(navigation3000Logic)
    const { aiChatBackendAvailable, aiChatRenderable, isPhaiSandboxFlagOn } = useValues(aiShellLogic)
    const tasksEnabled = useFeatureFlag('TASKS') || isPhaiSandboxFlagOn
    // Chat keeps a working home for task history and filters, so only an empty Chat tab is disabled.
    // A production build without the chat backend (and without tasks) omits the tab entirely; a
    // development build keeps it as a disabled placeholder.
    const isChatTabDisabled = !aiChatBackendAvailable && !tasksEnabled
    const showChatTab = tasksEnabled || aiChatRenderable
    const selectedTab: NavExperimentTab = isChatTabDisabled && activeTab === 'chat' ? 'home' : activeTab
    const { toggleCommand } = useActions(commandLogic)
    const isOverlayOpen = isNavCollapsed && isNavOverlayOpen
    const isLayoutNavCollapsed = isNavCollapsed && !isOverlayOpen

    useEffect(() => {
        // A persisted chat selection must not leave the nav on a tab that cannot be opened.
        if (isChatTabDisabled && activeTab === 'chat') {
            setNavExperimentTab('home')
        }
    }, [isChatTabDisabled, activeTab, setNavExperimentTab])

    useShortcut({
        name: 'ToggleLeftNav',
        keybind: [keyBinds.toggleLeftNav, keyBinds.toggleLeftNavFallback],
        intent: 'Toggle collapse left navigation',
        interaction: 'function',
        callback: toggleLayoutNavCollapsed,
        ignoreInEditable: true,
    })

    function openCollapsedTab(tab: NavExperimentTab): void {
        if (tab === 'chat' && isChatTabDisabled) {
            return
        }
        if (isNavCollapsed) {
            if (tab === 'chat') {
                toggleLayoutNavCollapsed(false)
            } else {
                setNavOverlayOpen(true)
            }
        }
    }

    return (
        <div className={cn('flex gap-0 relative', isOverlayOpen && 'w-[var(--project-navbar-width-collapsed)]')}>
            {isOverlayOpen && (
                <button
                    type="button"
                    className="fixed inset-0 z-[var(--z-layout-navbar)] cursor-default"
                    aria-label="Close navigation"
                    data-attr="nav-overlay-dismiss"
                    tabIndex={-1}
                    onClick={() => setNavOverlayOpen(false)}
                />
            )}
            <nav
                className={cn(
                    navBarStyles({
                        isLayoutNavCollapsed,
                        isMobileLayout,
                    }),
                    isLayoutNavCollapsed && 'gap-px',
                    '@container/sidebar',
                    isOverlayOpen && 'absolute top-0 left-0 shadow-lg border-r'
                )}
                data-nav-overlay={isOverlayOpen || undefined}
                onKeyDown={(event) => {
                    if (isOverlayOpen && event.key === 'Escape' && !event.defaultPrevented) {
                        event.stopPropagation()
                        setNavOverlayOpen(false)
                        containerRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()
                    }
                }}
                ref={containerRef}
            >
                <div
                    className={cn(
                        'flex justify-between items-center',
                        isLayoutNavCollapsed ? 'justify-center' : 'h-[var(--scene-layout-header-height)]'
                    )}
                >
                    <div
                        className={cn('flex gap-1 items-center rounded-md w-full px-1 pt-2 pb-1', {
                            'flex-col pt-2 pb-0': isLayoutNavCollapsed,
                        })}
                    >
                        <NewAccountMenu isLayoutNavCollapsed={isLayoutNavCollapsed} />

                        <NavSearchButton toggleCommand={toggleCommand} showShortcut={!isLayoutNavCollapsed} />
                    </div>
                </div>

                <Tabs.Root
                    className="z-[var(--z-main-nav)] flex flex-col flex-1 overflow-hidden [--left-nav-width:initial] [--project-navbar-width:initial]"
                    value={selectedTab}
                    onValueChange={(value) => {
                        const tab = value as NavExperimentTab
                        if (tab === 'chat' && isChatTabDisabled) {
                            return
                        }
                        posthog.capture('nav tab clicked', { tab })
                        setNavExperimentTab(tab)
                        openCollapsedTab(tab)
                        clearActivePanelIdentifier()
                        showLayoutPanel(false)
                    }}
                    orientation={isLayoutNavCollapsed ? 'vertical' : 'horizontal'}
                >
                    <div className="p-1">
                        <Tabs.List
                            className={cn(
                                'relative flex items-center gap-1 shrink-0 z-0 p-1 rounded-lg bg-(--color-bg-fill-highlight-50) dark:bg-surface-primary',
                                isLayoutNavCollapsed && 'flex-col'
                            )}
                        >
                            {TAB_CONFIG.filter((tab) => tab.id !== 'chat' || showChatTab).map((tab) => {
                                const isDisabled = tab.id === 'chat' && isChatTabDisabled
                                return (
                                    <Tabs.Tab
                                        key={tab.id}
                                        value={tab.id}
                                        disabled={isDisabled}
                                        onClick={() => openCollapsedTab(tab.id)}
                                        render={(props) => (
                                            <ButtonPrimitive
                                                {...props}
                                                disabled={isDisabled}
                                                disabledReasons={
                                                    isDisabled ? { [AI_CHAT_UNAVAILABLE_REASON]: true } : undefined
                                                }
                                                // A disabled button with a tooltip sits in a `w-fit` wrapper; keep
                                                // the tab sharing the horizontal row's width.
                                                buttonWrapper={
                                                    isDisabled && !isLayoutNavCollapsed
                                                        ? (button) => (
                                                              <div className="flex flex-1 min-w-0 [&>span]:flex-1">
                                                                  {button}
                                                              </div>
                                                          )
                                                        : undefined
                                                }
                                                className={cn(
                                                    'group gap-1 data-[composite-item-active]:bg-surface-tertiary justify-center',
                                                    // In the vertical collapsed list, flex-1 would override the button height
                                                    !isLayoutNavCollapsed && 'flex-1 min-w-0'
                                                )}
                                                iconOnly={isLayoutNavCollapsed}
                                                tooltip={tab.label}
                                                aria-label={
                                                    isDisabled
                                                        ? `${tab.label}. ${AI_CHAT_UNAVAILABLE_REASON}`
                                                        : tab.label
                                                }
                                                data-attr={
                                                    isLayoutNavCollapsed && tab.id === 'chat'
                                                        ? 'nav-tab-chat-collapsed'
                                                        : `nav-tab-${tab.id}`
                                                }
                                            >
                                                <span
                                                    className={cn(
                                                        'flex size-4',
                                                        isDisabled
                                                            ? 'text-tertiary'
                                                            : activeTab === tab.id
                                                              ? 'text-primary'
                                                              : 'text-secondary group-hover:text-primary'
                                                    )}
                                                >
                                                    {tab.icon}
                                                </span>
                                                {!isLayoutNavCollapsed && (
                                                    <span
                                                        className={cn(
                                                            'text-xs',
                                                            '@max-[200px]/sidebar:hidden',
                                                            isDisabled
                                                                ? 'text-tertiary'
                                                                : activeTab === tab.id
                                                                  ? 'text-primary'
                                                                  : 'text-secondary group-hover:text-primary'
                                                        )}
                                                    >
                                                        {tab.label}
                                                    </span>
                                                )}
                                            </ButtonPrimitive>
                                        )}
                                    />
                                )
                            })}
                        </Tabs.List>
                    </div>

                    <div
                        className={cn(
                            'flex-1 overflow-hidden relative',
                            isLayoutNavCollapsed && '[&>[role=tabpanel]]:hidden'
                        )}
                    >
                        {isLayoutNavCollapsed && (
                            <div className="absolute inset-0 flex flex-col items-center group/colorful-product-icons colorful-product-icons-true">
                                <NavStarredProductsTree treeSize="narrow" />
                            </div>
                        )}
                        <Tabs.Panel value="home" className="absolute inset-0 flex flex-col" keepMounted tabIndex={-1}>
                            <NavTabProducts />
                        </Tabs.Panel>
                        {visitedNavTabs.includes('files') && (
                            <Tabs.Panel
                                value="files"
                                className="absolute inset-0 flex flex-col"
                                keepMounted
                                tabIndex={-1}
                            >
                                <NavTabFiles />
                            </Tabs.Panel>
                        )}
                        {/* Lazy until first activated: the visited list only ever grows, so once
                            mounted the panel never unmounts — keepMounted then preserves it across
                            tab switches. Users who never open chat never pay for its chunk. */}
                        {visitedNavTabs.includes('chat') && !isChatTabDisabled && (
                            <Tabs.Panel
                                value="chat"
                                className="absolute inset-0 flex flex-col"
                                keepMounted
                                tabIndex={-1}
                            >
                                <Suspense
                                    fallback={
                                        <div className="flex flex-col gap-px px-1 pt-2">
                                            {Array.from({ length: 15 }).map((_, index) => (
                                                <WrappingLoadingSkeleton fullWidth key={index}>
                                                    <ButtonPrimitive aria-hidden inert menuItem />
                                                </WrappingLoadingSkeleton>
                                            ))}
                                        </div>
                                    }
                                >
                                    <NavTabChat />
                                </Suspense>
                            </Tabs.Panel>
                        )}
                    </div>

                    <div className="px-2">
                        <div className="h-px bg-border-primary " />
                    </div>

                    <div className="p-1">
                        <NavBarFooter isLayoutNavCollapsed={isLayoutNavCollapsed} />
                    </div>
                </Tabs.Root>
                {!isMobileLayout && !isOverlayOpen && (
                    <NavBarResizeHandle
                        containerRef={containerRef}
                        className={cn('top-3 -right-px bottom-4 z-2', {
                            'top-0': isLayoutPanelVisible,
                        })}
                    />
                )}
            </nav>

            {/* Desktop renders panel content inline next to the nav (PanelLayoutPanel's
                ResizableElement positions it via left:100% of this flex parent). On mobile we
                lift the panel out to PanelLayout.tsx so it can have its own stacking context
                independent of #project-panel-layout — this lets the dim overlay slot between
                the nav and the panel. */}
            {!isMobileLayout && <PanelLayoutPanels />}
        </div>
    )
})

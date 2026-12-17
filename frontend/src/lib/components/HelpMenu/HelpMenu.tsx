import { Menu } from '@base-ui/react/menu'
import { useActions, useValues } from 'kea'

import { IconDatabase, IconOpenSidebar, IconServer, IconShieldLock, IconSparkles } from '@posthog/icons'

import { IconMenu, IconWithBadge } from 'lib/lemon-ui/icons'
import { KeyboardShortcut } from 'lib/lemon-ui/KeyboardShortcut/KeyboardShortcut'
import { LemonBadge } from 'lib/lemon-ui/LemonBadge/LemonBadge'
import { Link } from 'lib/lemon-ui/Link/Link'
import { ScrollableShadows } from 'lib/lemon-ui/ScrollableShadows/ScrollableShadows'
import { preflightLogic } from 'lib/logic/preflightLogic'
import { ButtonPrimitive } from 'lib/ui/Button/ButtonPrimitives'
import { Label } from 'lib/ui/Label/Label'
import { MenuOpenIndicator } from 'lib/ui/Menus/Menus'
import { urls } from 'scenes/urls'
import { userLogic } from 'scenes/userLogic'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'
import { sidePanelStateLogic } from '~/layout/navigation-3000/sidepanel/sidePanelStateLogic'
import { SidePanelTab } from '~/types'

import { NavSwitchMoreMenuItem } from '../NavSwitch/NavSwitchMoreMenuItem'
import { RenderKeybind } from '../Shortcuts/RenderKeybind'
import { keyBinds } from '../Shortcuts/shortcuts'
import { openCHQueriesDebugModal } from '../Shortcuts/utils/DebugCHQueries'
import { healthSummaryLabel } from './healthSummaryLabel'
import { healthSummaryLogic } from './healthSummaryLogic'
import { helpMenuLogic } from './helpMenuLogic'

export function HelpMenu({ iconOnly = false }: { iconOnly?: boolean }): JSX.Element {
    const { openSidePanel } = useActions(sidePanelStateLogic)
    const { isHelpMenuOpen, triggerBadgeContent, triggerBadgeStatus } = useValues(helpMenuLogic)
    const { setHelpMenuOpen } = useActions(helpMenuLogic)
    const { user } = useValues(userLogic)
    const { preflight, proprietaryFeaturesDisabledReason, proprietaryFeaturesRenderable } = useValues(preflightLogic)
    const { aiChatBackendAvailable, aiChatRenderable } = useValues(aiShellLogic)
    const { healthSummary, unsnoozedCount, snoozedCount } = useValues(healthSummaryLogic)

    return (
        <Menu.Root open={isHelpMenuOpen} onOpenChange={setHelpMenuOpen}>
            <Menu.Trigger
                render={
                    <ButtonPrimitive
                        tooltip={
                            iconOnly ? (
                                <>
                                    More
                                    <RenderKeybind keybind={[keyBinds.helpMenu]} className="ml-1" />
                                </>
                            ) : undefined
                        }
                        tooltipPlacement="right"
                        tooltipCloseDelayMs={0}
                        iconOnly={iconOnly}
                        className="group"
                        menuItem={!iconOnly}
                        fullWidth={iconOnly}
                        data-attr="help-menu-button"
                    >
                        <span className="flex text-secondary group-hover:text-primary">
                            <IconWithBadge
                                content={triggerBadgeContent}
                                size="xsmall"
                                status={triggerBadgeStatus}
                                className="flex"
                            >
                                <IconMenu className="size-[17px]" />
                            </IconWithBadge>
                        </span>
                        {!iconOnly && (
                            <>
                                <span className="-ml-px">More</span>
                                <MenuOpenIndicator direction="up" />
                            </>
                        )}
                    </ButtonPrimitive>
                }
            />
            <Menu.Portal>
                <Menu.Backdrop className="fixed inset-0 z-[var(--z-modal)]" />
                <Menu.Positioner
                    className="z-[var(--z-popover)]"
                    side="top"
                    align="start"
                    sideOffset={8}
                    collisionPadding={{ left: 0, top: 50, bottom: 50 }}
                >
                    <Menu.Popup className="primitive-menu-content max-h-[calc(var(--available-height)-4px)] min-w-[250px]">
                        <ScrollableShadows
                            direction="vertical"
                            styledScrollbars
                            className="flex flex-col gap-px overflow-x-hidden"
                            innerClassName="primitive-menu-content-inner p-1 "
                        >
                            <NavSwitchMoreMenuItem />
                            <div className="flex flex-col gap-px">
                                <Label intent="menu" className="px-2">
                                    Help
                                </Label>
                                {aiChatRenderable && (
                                    <Menu.Item
                                        render={(props) =>
                                            aiChatBackendAvailable ? (
                                                <Link
                                                    {...props}
                                                    to={urls.ai()}
                                                    buttonProps={{ menuItem: true }}
                                                    data-attr="more-menu-ask-ai-button"
                                                >
                                                    Ask Hoggium AI
                                                    <IconSparkles className="text-ai" />
                                                </Link>
                                            ) : (
                                                <ButtonPrimitive
                                                    {...props}
                                                    menuItem
                                                    disabled
                                                    disabledReasons={{ [AI_CHAT_UNAVAILABLE_REASON]: true }}
                                                    data-attr="more-menu-ask-ai-button"
                                                >
                                                    Ask Hoggium AI
                                                    <IconSparkles className="text-ai" />
                                                </ButtonPrimitive>
                                            )
                                        }
                                    />
                                )}
                                {proprietaryFeaturesRenderable && (
                                    <Menu.Item
                                        onClick={() => {
                                            if (!proprietaryFeaturesDisabledReason) {
                                                openSidePanel(SidePanelTab.Support)
                                            }
                                        }}
                                        render={
                                            <ButtonPrimitive
                                                menuItem
                                                disabled={!!proprietaryFeaturesDisabledReason}
                                                disabledReasons={
                                                    proprietaryFeaturesDisabledReason
                                                        ? { [proprietaryFeaturesDisabledReason]: true }
                                                        : undefined
                                                }
                                                data-attr="more-menu-support-button"
                                            >
                                                Support
                                                <IconOpenSidebar className="size-3" />
                                            </ButtonPrimitive>
                                        }
                                    />
                                )}
                                <Label intent="menu" className="px-2 mt-3">
                                    System
                                </Label>
                                <Menu.Item
                                    render={(props) => (
                                        <Link
                                            {...props}
                                            to={urls.health()}
                                            buttonProps={{ menuItem: true }}
                                            tooltip={
                                                healthSummary
                                                    ? healthSummaryLabel(unsnoozedCount, snoozedCount)
                                                    : undefined
                                            }
                                            tooltipPlacement="right"
                                            tooltipCloseDelayMs={0}
                                            data-attr="more-menu-health-button"
                                        >
                                            Health
                                            {healthSummary && (
                                                <LemonBadge
                                                    size="small"
                                                    content={triggerBadgeContent}
                                                    status={triggerBadgeStatus}
                                                />
                                            )}
                                        </Link>
                                    )}
                                />

                                <Menu.Item
                                    render={(props) => (
                                        <Link
                                            {...props}
                                            to={urls.exports()}
                                            buttonProps={{ menuItem: true }}
                                            data-attr="more-menu-exports-button"
                                        >
                                            Exports
                                        </Link>
                                    )}
                                />

                                {user?.is_staff && (
                                    <Menu.SubmenuRoot>
                                        <Menu.SubmenuTrigger
                                            render={
                                                <ButtonPrimitive menuItem data-attr="help-menu-admin-button">
                                                    Admin (Lucky you!)
                                                    <MenuOpenIndicator intent="sub" />
                                                </ButtonPrimitive>
                                            }
                                        />
                                        <Menu.Portal>
                                            <Menu.Positioner
                                                className="z-[var(--z-popover)]"
                                                collisionPadding={{ top: 50, bottom: 50 }}
                                            >
                                                <Menu.Popup className="primitive-menu-content max-h-[calc(var(--available-height)-4px)] min-w-[250px]">
                                                    <ScrollableShadows
                                                        direction="vertical"
                                                        styledScrollbars
                                                        className="flex flex-col gap-px overflow-x-hidden"
                                                        innerClassName="primitive-menu-content-inner p-1 "
                                                    >
                                                        <Menu.Item
                                                            render={(props) => (
                                                                <Link
                                                                    {...props}
                                                                    to="/admin/"
                                                                    buttonProps={{ menuItem: true }}
                                                                    data-attr="help-menu-django-admin-button"
                                                                    disableClientSideRouting
                                                                >
                                                                    <IconShieldLock />
                                                                    Django admin
                                                                </Link>
                                                            )}
                                                        />
                                                        <Menu.Item
                                                            render={(props) => (
                                                                <Link
                                                                    {...props}
                                                                    to={urls.instanceStatus()}
                                                                    buttonProps={{ menuItem: true }}
                                                                    tooltip="Async migrations"
                                                                    tooltipPlacement="right"
                                                                    data-attr="help-menu-instance-panel-button"
                                                                >
                                                                    <IconServer />
                                                                    Instance panel
                                                                </Link>
                                                            )}
                                                        />

                                                        {user?.is_impersonated ||
                                                        preflight?.is_debug ||
                                                        preflight?.instance_preferences?.debug_queries ? (
                                                            <Menu.Item
                                                                onClick={() => {
                                                                    openCHQueriesDebugModal()
                                                                }}
                                                                render={
                                                                    <ButtonPrimitive
                                                                        menuItem
                                                                        data-attr="help-menu-debug-ch-queries-button"
                                                                    >
                                                                        <IconDatabase />
                                                                        Debug CH queries
                                                                        <KeyboardShortcut
                                                                            command
                                                                            option
                                                                            tab
                                                                            className="ml-auto"
                                                                        />
                                                                    </ButtonPrimitive>
                                                                }
                                                            />
                                                        ) : null}
                                                    </ScrollableShadows>
                                                </Menu.Popup>
                                            </Menu.Positioner>
                                        </Menu.Portal>
                                    </Menu.SubmenuRoot>
                                )}
                            </div>
                        </ScrollableShadows>
                    </Menu.Popup>
                </Menu.Positioner>
            </Menu.Portal>
        </Menu.Root>
    )
}

import { useValues } from 'kea'

import { DropdownMenuItem, DropdownMenuSeparator } from '@hoggium/quill'

import { navSwitchLogic } from 'lib/components/NavSwitch/navSwitchLogic'
import { urls } from 'scenes/urls'

import { TodayHelpSupportItem } from './TodayHelpSupportItem'
import { todayMenuLinkItem } from './todayMenuLinkItem'
import { TodayNavSwitchMenuItem } from './TodayNavSwitchMenuItem'
import { SEVERITY_TEXT_CLASS } from './todayRailSeverity'
import { todayRailStatusLogic } from './todayRailStatusLogic'

// pinned: the items' `data-attr`s match the classic help menu, so autocapture data stays continuous.
export function TodayHelpMenuItems(): JSX.Element {
    const { healthSeverity, healthText } = useValues(todayRailStatusLogic)
    const { switchAvailable } = useValues(navSwitchLogic)

    return (
        <>
            <TodayHelpSupportItem />
            <DropdownMenuSeparator />
            <DropdownMenuItem
                render={todayMenuLinkItem(urls.health())}
                description={
                    healthText && (
                        <span className={SEVERITY_TEXT_CLASS[healthSeverity === 'ok' ? 'none' : healthSeverity]}>
                            {healthText}
                        </span>
                    )
                }
                data-attr="more-menu-health-button"
            >
                Health
            </DropdownMenuItem>
            {switchAvailable && <TodayNavSwitchMenuItem />}
            <DropdownMenuSeparator />
            <DropdownMenuItem render={todayMenuLinkItem(urls.exports())} data-attr="more-menu-exports-button">
                Exports
            </DropdownMenuItem>
        </>
    )
}

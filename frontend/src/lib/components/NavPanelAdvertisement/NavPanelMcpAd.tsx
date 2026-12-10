import { useValues } from 'kea'

import { preflightLogic } from 'lib/logic/preflightLogic'

import { NavPanelPlacement } from './navPanelAdShared'
import { navPanelAdvertisementLogic } from './NavPanelAdvertisementLogic'
import { MCP_AD_LOGIC_PROPS, NavPanelMcpCard } from './NavPanelMcpCard'

/** Asks users whose agent has not connected to connect the Hoggium MCP server. */
export function NavPanelMcpAd({ placement }: { placement: NavPanelPlacement }): JSX.Element | null {
    const { hidden } = useValues(navPanelAdvertisementLogic(MCP_AD_LOGIC_PROPS))
    const { mcpServerAvailable } = useValues(preflightLogic)
    // Checked before the connection lookup mounts, so a dismissed or unavailable card never fetches connected apps.
    return hidden || !mcpServerAvailable ? null : <NavPanelMcpCard placement={placement} />
}

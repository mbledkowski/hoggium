import { Button } from '@hoggium/quill'
import { useActions, useValues } from 'kea'
import { useId } from 'react'

import { LinkPrimitive } from 'lib/lemon-ui/Link'
import { Tooltip } from 'lib/lemon-ui/Tooltip'
import { getSceneUnavailableReason } from 'scenes/sceneUnavailable'

import { TodayObjectIcon } from '~/layout/today/TodayObjectIcon'
import { todayShellLogic } from '~/layout/today/todayShellLogic'

import { TodayHomeHeading } from './TodayHomeHeading'
import { todayLogic } from './todayLogic'

const EXPLORE_SHOWN = 4

export function TodayExplore(): JSX.Element {
    const { exploreItems } = useValues(todayLogic)
    const { exploreOpened } = useActions(todayLogic)
    const { pickPane } = useActions(todayShellLogic)
    const titleId = useId()
    return (
        <section className="TodayHome__list" aria-labelledby={titleId}>
            <div className="TodayHome__headingRow">
                <TodayHomeHeading id={titleId}>Try a product</TodayHomeHeading>
                <Button
                    variant="link-muted"
                    size="sm"
                    className="-mx-2 -my-1 text-[13px]"
                    onClick={() => pickPane('products')}
                    data-attr="today-home-explore-all"
                >
                    All products
                </Button>
            </div>
            <ul className="TodayJumpList TodayJumpList--explore">
                {exploreItems.slice(0, EXPLORE_SHOWN).map((item, position) => {
                    const disabledReason = getSceneUnavailableReason(item.sceneKey)
                    const link = (
                        <LinkPrimitive
                            to={disabledReason ? undefined : item.to()}
                            className="TodayJumpRow__link"
                            disabled={!!disabledReason}
                            onClick={disabledReason ? undefined : () => exploreOpened(item.product, position)}
                            data-attr="today-home-explore"
                        >
                            {item.name}
                        </LinkPrimitive>
                    )
                    return (
                        <li key={item.product} className="TodayJumpRow">
                            <TodayObjectIcon type={item.icon} className="TodayJumpRow__icon" />
                            <div className="min-w-0">
                                {disabledReason ? <Tooltip title={disabledReason}>{link}</Tooltip> : link}
                                <span className="TodayJumpRow__meta">{item.description}</span>
                            </div>
                        </li>
                    )
                })}
            </ul>
        </section>
    )
}

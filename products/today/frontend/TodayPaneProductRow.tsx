import { useValues } from 'kea'
import { useMemo } from 'react'

import { preflightLogic } from 'lib/logic/preflightLogic'
import { getSceneUnavailableReason } from 'scenes/sceneUnavailable'

import { iconForType } from '~/layout/panel-layout/ProjectTree/defaultTree'
import { SidebarRow } from '~/layout/today/sidebar/SidebarRow'
import { TodayPaneProduct } from '~/layout/today/todayPaneProducts'
import { productPreview } from '~/layout/today/todayPreviewCards'
import { TodayPreviewTrigger } from '~/layout/today/TodayPreviewTrigger'
import { FileSystemIconType } from '~/queries/schema/schema-general'

export function TodayPaneProductRow({
    product,
    active,
    dataAttr,
    action,
}: {
    product: TodayPaneProduct
    active: boolean
    dataAttr: string
    action?: JSX.Element
}): JSX.Element {
    const { preflight, proprietaryFeaturesDisabledReason } = useValues(preflightLogic)
    const sceneDisabledReason = preflight ? getSceneUnavailableReason(product.item.sceneKey) : undefined
    // The shared card stores the payload, so it must keep its identity between renders.
    const preview = useMemo(() => productPreview(product.label, product.item), [product.label, product.item])
    // Pane specs whose page has no scene, such as Subscriptions, declare themselves proprietary-only instead.
    const disabledReason =
        (product.proprietaryOnly && proprietaryFeaturesDisabledReason) || sceneDisabledReason || undefined
    return (
        <TodayPreviewTrigger payload={preview} disabled={!!disabledReason}>
            <SidebarRow
                value={`product:${product.key}`}
                label={product.label}
                icon={iconForType(
                    (product.item.iconType ?? product.item.type) as FileSystemIconType,
                    product.item.iconColor
                )}
                to={product.href}
                active={active}
                action={action}
                dataAttr={`${dataAttr}-${product.key}`}
                disabledReason={disabledReason}
            />
        </TodayPreviewTrigger>
    )
}

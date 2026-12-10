import type { ComponentPropsWithoutRef } from 'react'

export interface CommonAssetProps {
    /** Convenience sizing: sets the rendered width. Height follows from the asset's aspect ratio. */
    size?: number | string
    /** Accessible label. Without one the asset is decorative. */
    title?: string
}

/** Props for an inline-SVG asset component. */
export type AssetSvgProps = Omit<ComponentPropsWithoutRef<'svg'>, 'title'> & CommonAssetProps

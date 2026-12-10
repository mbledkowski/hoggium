import type { ReactElement } from 'react'

import { useColorSchemeName } from '../theme'
import { BrandSvg } from './BrandSvg'
import brandLogos from './brandLogos.json'

interface HoggiumLogoProps {
    height?: number
}

export function HoggiumLogo({ height = 28 }: HoggiumLogoProps): ReactElement {
    return (
        <BrandSvg
            xml={brandLogos[useColorSchemeName()].landscape}
            width={(height * 146.15) / 28}
            height={height}
            accessibilityRole="image"
            accessibilityLabel="Hoggium"
        />
    )
}

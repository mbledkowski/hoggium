import type { ReactElement } from 'react'
import type { SvgProps } from 'react-native-svg'

import { useColorSchemeName } from '../theme'
import { BrandSvg } from './BrandSvg'
import brandLogos from './brandLogos.json'

export function LogomarkShapes({
    height,
    ...props
}: Pick<SvgProps, 'accessibilityRole' | 'accessibilityLabel'> & {
    height: number
}): ReactElement {
    const logo = brandLogos[useColorSchemeName()]
    return <BrandSvg xml={logo.logomark} width={height} height={height} {...props} />
}

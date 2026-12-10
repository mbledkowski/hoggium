import type { ReactElement } from 'react'
import { LogomarkShapes } from './LogomarkShapes'

interface HoggiumLogomarkProps {
    height?: number
}

export function HoggiumLogomark({ height = 18 }: HoggiumLogomarkProps): ReactElement {
    return <LogomarkShapes height={height} accessibilityRole="image" accessibilityLabel="Hoggium" />
}

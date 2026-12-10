import {
    forwardRef,
    useCallback,
    useEffect,
    useImperativeHandle,
    useRef,
    type ComponentPropsWithoutRef,
    type CSSProperties,
    type MouseEvent as ReactMouseEvent,
} from 'react'

import { cn } from 'lib/utils/css-classes'

import markColorUrl from './assets/hoggium-logo-color.svg'
import fullColorLightUrl from './assets/hoggium-logo-full-color-light.svg'
import fullGrayscaleDarkUrl from './assets/hoggium-logo-full-grayscale-dark.svg'
import markGrayscaleUrl from './assets/hoggium-logo-grayscale.svg'

/**
 * Hoggium's own brand artwork, imported from the SVGs in `./assets/` so every build that uses this
 * module gets them from its own origin, the toolbar and the extension included. `public/hoggium/`
 * holds the same files for Django templates. This module is the single app-facing source of the
 * logo and chooses the light, dark, print and mono treatment per surface. Import `Logo` /
 * `Logomark` from `lib/brand`.
 */

export type LogoSizeToken = 'xs' | 'sm' | 'md' | 'lg' | 'xl'
export type LogoSize = LogoSizeToken | number

const LOGO_SIZE_HEIGHTS: Record<LogoSizeToken, number> = {
    xs: 20,
    sm: 24,
    md: 28,
    lg: 32,
    xl: 48,
}

export type LogoVariant = 'gradient' | 'mono' | 'print'
export type LogoLayout = 'landscape' | 'stacked' | 'logomark' | 'wordmark'

const FULL_COLOR_LIGHT = fullColorLightUrl
const FULL_GRAYSCALE_DARK = fullGrayscaleDarkUrl
const MARK_COLOR = markColorUrl
const MARK_GRAYSCALE = markGrayscaleUrl

export const LOGOMARK_COLOR_URL = MARK_COLOR

// The artwork's viewBox, used to reserve the same space as the source SVG.
const LOCKUP_ASPECT = 146.15 / 28
const MARK_ASPECT = 1

type NativeAssetProps = Omit<ComponentPropsWithoutRef<'img'>, 'src' | 'width' | 'height'>
type WithLogoSize<P> = Omit<P, 'size' | 'width' | 'height'> & {
    size?: LogoSize
}

export type AppLogoProps = WithLogoSize<
    NativeAssetProps & {
        variant?: LogoVariant
        /** Accepted for callers that pick a layout. The supplied artwork has one landscape lockup. */
        layout?: LogoLayout
        color?: string
        title?: string
    }
>

export type LogomarkHandle = {
    readonly svg: HTMLElement | null
    jump(magnitude?: number): boolean
}

export type AppLogomarkProps = WithLogoSize<
    NativeAssetProps & {
        variant?: LogoVariant
        color?: string
        title?: string
        jumpOnClick?: boolean
        autoJumpMs?: number
        jumpHeight?: number
        airtimeMs?: number
    }
>

function sizingStyle(
    size: LogoSize | undefined,
    style: CSSProperties | undefined,
    className: string | undefined
): CSSProperties {
    const tokenHeight = typeof size === 'number' ? size : size ? LOGO_SIZE_HEIGHTS[size] : undefined
    // Token/explicit height wins over caller style.width:100% so sized marks stay correct.
    // Without one, an unsized mark fills its container; a caller that passes className sizes it
    // with classes instead, which an inline width would silently defeat.
    return {
        ...style,
        ...(tokenHeight != null
            ? { width: 'auto', height: tokenHeight }
            : { width: style?.width ?? (className ? undefined : '100%') }),
    }
}

function resolveMonoColor(color: string | undefined): string | undefined {
    // Stories pass color="primary" to mean theme/currentColor, not a CSS named color.
    if (!color || color === 'primary' || color === 'currentColor') {
        return undefined
    }
    return color
}

type AssetProps = NativeAssetProps & {
    src: string
    title?: string
    size?: LogoSize
    aspect: number
}

const BrandImage = forwardRef<HTMLImageElement, AssetProps>(function BrandImage(
    { src, title, className, style, size, aspect, ...props },
    ref
): JSX.Element {
    return (
        <img
            ref={ref}
            src={src}
            alt={title ?? ''}
            aria-hidden={title ? undefined : true}
            role={title ? 'img' : undefined}
            className={className}
            style={{
                ...sizingStyle(size, style, className),
                aspectRatio: String(aspect),
                objectFit: 'contain',
            }}
            draggable={false}
            {...props}
        />
    )
})

/**
 * The mask as a CSS `url()` token. The toolbar builds inline SVGs as data URLs that keep their
 * quotes, and a quote inside a quoted `url()` ends the value early, so the browser drops the mask.
 */
function maskImage(src: string): string {
    const url = src.replace(/["\\\n\r\f]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    return `url("${url}")`
}

const MonoBrandImage = forwardRef<HTMLSpanElement, AssetProps & { color?: string }>(function MonoBrandImage(
    { src, color, title, className, style, size, aspect, ...props },
    ref
): JSX.Element {
    const mask = maskImage(src)
    const monoColor = resolveMonoColor(color)

    return (
        <span
            ref={ref}
            role={title ? 'img' : undefined}
            aria-label={title}
            // Utilities are generated with !important, so bg-current would override an inline color.
            className={cn('inline-block', !monoColor && 'bg-current', className)}
            style={{
                ...sizingStyle(size, style, className),
                aspectRatio: String(aspect),
                maskImage: mask,
                maskSize: 'contain',
                maskRepeat: 'no-repeat',
                maskPosition: 'center',
                WebkitMaskImage: mask,
                WebkitMaskSize: 'contain',
                WebkitMaskRepeat: 'no-repeat',
                WebkitMaskPosition: 'center',
                backgroundColor: monoColor,
            }}
            {...props}
        />
    )
})

export const Logomark = forwardRef<LogomarkHandle, AppLogomarkProps>(function Logomark(
    {
        variant = 'gradient',
        color,
        title,
        className,
        style,
        size,
        jumpOnClick,
        autoJumpMs,
        jumpHeight = 6,
        airtimeMs = 400,
        onClick,
        ...props
    }: AppLogomarkProps,
    ref
): JSX.Element {
    const markRef = useRef<HTMLElement | null>(null)
    const setMark = useCallback((node: HTMLElement | null): void => {
        markRef.current = node
    }, [])
    const jumps = useRef(0)

    const jump = useCallback(
        (magnitude = 1): boolean => {
            const mark = markRef.current
            if (!mark || !mark.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
                return false
            }
            const lift = jumpHeight * magnitude
            mark.animate(
                [
                    { transform: 'translateY(0)' },
                    { transform: `translateY(-${lift}px)` },
                    { transform: 'translateY(0)' },
                ],
                { duration: airtimeMs, easing: 'ease-out' }
            )
            return true
        },
        [airtimeMs, jumpHeight]
    )

    useImperativeHandle(
        ref,
        () => ({
            get svg() {
                return markRef.current
            },
            jump,
        }),
        [jump]
    )

    useEffect(() => {
        if (!autoJumpMs) {
            return
        }
        const id = window.setInterval(() => jump(), autoJumpMs)
        return () => window.clearInterval(id)
    }, [autoJumpMs, jump])

    const handleClick = useCallback(
        (event: ReactMouseEvent<HTMLImageElement>): void => {
            onClick?.(event)
            if (!jumpOnClick) {
                return
            }
            jumps.current = (jumps.current + 1) % 8
            jump(1.5 ** (jumps.current - 2))
        },
        [jump, jumpOnClick, onClick]
    )

    const common = {
        title,
        className,
        style,
        size,
        aspect: MARK_ASPECT,
        onClick: handleClick,
        ...props,
    }

    if (variant === 'mono') {
        return <MonoBrandImage ref={setMark} src={MARK_GRAYSCALE} color={color} {...common} />
    }
    return <BrandImage ref={setMark} src={MARK_COLOR} {...common} />
})

function LockupAsset({
    variant = 'gradient',
    color,
    className,
    style,
    size,
    title,
    layout: _layout,
    ...props
}: AppLogoProps): JSX.Element {
    const common = {
        title,
        className,
        style,
        size,
        aspect: LOCKUP_ASPECT,
        ...props,
    }
    if (variant === 'mono') {
        return <MonoBrandImage src={FULL_COLOR_LIGHT} color={color} {...common} />
    }
    return <BrandImage src={FULL_COLOR_LIGHT} {...common} />
}

export function Logo(props: AppLogoProps): JSX.Element {
    const { layout, size, ...rest } = props

    if (layout === 'logomark') {
        return <Logomark {...rest} size={size} />
    }
    if (rest.variant) {
        return <LockupAsset {...rest} size={size} />
    }
    return (
        <>
            <LockupAsset {...rest} size={size} className={cn('dark:hidden', rest.className)} />
            <BrandImage
                {...rest}
                src={FULL_GRAYSCALE_DARK}
                size={size}
                aspect={LOCKUP_ASPECT}
                className={cn('hidden dark:block', rest.className)}
            />
        </>
    )
}

export type { AssetSvgProps } from './types'

import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const brandDir = new URL('assets/brand/', root)

function readBrandSvg(filename) {
    return readFileSync(new URL(filename, brandDir), 'utf8').trim()
}

function recolorGrayscaleSvg(svg, color) {
    return svg.replaceAll('fill="#181818"', `fill="${color}"`)
}

function renderSvgToPng(svg, outputPath, { size, canvas = size, background = 'none', opaque = false }) {
    const args = ['-background', background, '-density', '512', 'svg:-', '-resize', `${size}x${size}`]
    if (canvas !== size) {
        args.push('-gravity', 'center', '-extent', `${canvas}x${canvas}`)
    }
    if (opaque) {
        args.push('-background', background, '-alpha', 'remove', '-alpha', 'off')
    }
    const format = opaque ? 'PNG24:-' : 'PNG32:-'
    args.push(format)
    const png = execFileSync('magick', args, { input: svg })
    writeFileSync(new URL(outputPath, root), png)
}

function generateAppLogos() {
    const lightLandscape = readBrandSvg('hoggium-logo-full-color-light.svg')
    const darkLandscape = readBrandSvg('hoggium-logo-full-grayscale-dark.svg')
    const colorMark = readBrandSvg('hoggium-logo-color.svg')
    const grayscaleMark = readBrandSvg('hoggium-logo-grayscale.svg')
    const darkMark = recolorGrayscaleSvg(grayscaleMark, '#e7e7e7')

    const logos = {
        light: {
            landscape: lightLandscape,
            logomark: colorMark,
        },
        dark: {
            landscape: darkLandscape,
            logomark: darkMark,
        },
    }
    writeFileSync(new URL('src/ui/icons/brandLogos.json', root), `${JSON.stringify(logos, null, 4)}\n`)
    renderSvgToPng(colorMark, 'assets/splash-icon.png', { size: 1024 })
    renderSvgToPng(darkMark, 'assets/splash-icon-dark.png', { size: 1024 })
    renderSvgToPng(colorMark, 'assets/favicon.png', { size: 48 })
}

function generateIcons() {
    const colorMark = readBrandSvg('hoggium-logo-color.svg')
    const whiteMark = recolorGrayscaleSvg(readBrandSvg('hoggium-logo-grayscale.svg'), '#ffffff')

    // 640px centered inside 1024px fits Android adaptive icon safe zones and leaves room for DEV/PREVIEW bands.
    renderSvgToPng(colorMark, 'assets/icon.png', { size: 640, canvas: 1024, background: '#FFFFFF', opaque: true })
    renderSvgToPng(colorMark, 'assets/adaptive-icon.png', {
        size: 640,
        canvas: 1024,
        background: '#FFFFFF',
        opaque: true,
    })
    renderSvgToPng(colorMark, 'assets/app.icon/Assets/logo.png', { size: 680, canvas: 1024 })
    renderSvgToPng(whiteMark, 'assets/app.icon/Assets/logo-dark.png', { size: 680, canvas: 1024 })
    renderSvgToPng(whiteMark, 'assets/app.icon/Assets/logo-mono.png', { size: 680, canvas: 1024 })
}

switch (process.argv[2]) {
    case 'app':
        generateAppLogos()
        break
    case 'icon':
        generateIcons()
        break
    case 'all':
        generateAppLogos()
        generateIcons()
        break
    default:
        throw new Error('Usage: pnpm brand:generate app|icon|all')
}

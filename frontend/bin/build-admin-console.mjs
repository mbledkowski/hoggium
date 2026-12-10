// Build frontend/public/admin-console/: the staff console's quill stylesheet and its Hoggium icon.

import tailwindcss from '@tailwindcss/postcss'
import autoprefixer from 'autoprefixer'
import fs from 'fs'
import path from 'path'
import postcss from 'postcss'
import postcssPresetEnv from 'postcss-preset-env'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const FRONTEND = path.resolve(__dirname, '..')
const SOURCE = path.join(FRONTEND, 'src/styles/admin-console.css')
const OUT_DIR = path.join(FRONTEND, 'public/admin-console')

// Browserslist otherwise follows NODE_ENV, and a shell with NODE_ENV=development would build for the
// development targets, which keep oklch() colors that older production browsers cannot read.
process.env.BROWSERSLIST_ENV = 'production'

async function buildStylesheet() {
    const result = await postcss([tailwindcss, autoprefixer, postcssPresetEnv({ stage: 0 })]).process(
        fs.readFileSync(SOURCE, 'utf8'),
        { from: SOURCE }
    )
    for (const warning of result.warnings()) {
        console.warn(warning.toString())
    }
    fs.writeFileSync(path.join(OUT_DIR, 'console.css'), result.css)
}

function writeMonoIcon() {
    const icon = fs.readFileSync(path.join(FRONTEND, 'public/hoggium/hoggium-logo-grayscale.svg'), 'utf8')
    fs.writeFileSync(path.join(OUT_DIR, 'hoggium-icon-mono.svg'), icon.replace(/fill="[^"]+"/g, 'fill="#fff"'))
}

fs.mkdirSync(OUT_DIR, { recursive: true })
fs.rmSync(path.join(OUT_DIR, 'fonts'), { recursive: true, force: true })
fs.rmSync(path.join(OUT_DIR, 'hoggies'), { recursive: true, force: true })
fs.rmSync(path.join(OUT_DIR, 'crests'), { recursive: true, force: true })
fs.rmSync(path.join(OUT_DIR, 'posthog-icon-mono.svg'), { force: true })
await buildStylesheet()
writeMonoIcon()

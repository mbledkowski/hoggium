import { PLACEHOLDER_SVG_DATA_IMAGE_URL } from '../mobile/transformer/shared'

const BLOCKED_ELEMENT_TITLE = 'Hidden from recording'
const BLOCKED_ELEMENT_DESCRIPTION = "The site's code excludes this element from recording."

const FONT = `font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"`
const CARD = '#ffffff'
const TITLE = `<text x="195" y="27" text-anchor="middle" ${FONT} font-size="15" font-weight="600" fill="#1d1f27">${BLOCKED_ELEMENT_TITLE}</text>`
const DESCRIPTION = `<text x="195" y="50" text-anchor="middle" ${FONT} font-size="12.5" fill="#5f6168">${BLOCKED_ELEMENT_DESCRIPTION}</text>`

function svgUrl(width: number, height: number, body: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

const MEDIUM_LABEL = svgUrl(390, 68, `<rect width="390" height="68" rx="12" fill="${CARD}"/>${TITLE}${DESCRIPTION}`)
const SMALL_LABEL = svgUrl(
    200,
    34,
    `<rect width="200" height="34" rx="17" fill="${CARD}"/>` +
        `<text x="100" y="22" text-anchor="middle" ${FONT} font-size="13" font-weight="600" fill="#1d1f27">${BLOCKED_ELEMENT_TITLE}</text>`
)

/** A background size that is `size` when the element is at least `min` along that axis, and 0 (not drawn) when smaller. */
function shownFrom(min: string, size: string): string {
    return `clamp(0px, (100% - ${min} + 1px) * 1000, ${size})`
}

/**
 * Labels an element the site blocked from recording, for the in-app player only. The headless renderer keeps the
 * plain stripes, so MP4 exports and the frames sent to an LLM never show this text as if it were page content.
 * Each label shows only from the element size where it reads well, and the larger ones cover the smaller ones.
 * `!important` because rrweb inserts this before the site's stylesheets, whose background rules would otherwise win.
 */
export const BLOCKED_ELEMENT_STYLE_RULE = `.ph-no-capture {
    background-image: ${MEDIUM_LABEL}, ${SMALL_LABEL}, ${PLACEHOLDER_SVG_DATA_IMAGE_URL} !important;
    background-position: center !important;
    background-repeat: no-repeat, no-repeat, repeat !important;
    background-size:
        ${shownFrom('320px', 'min(390px, 90%)')} ${shownFrom('56px', '100%')},
        ${shownFrom('150px', 'min(200px, 90%)')} ${shownFrom('28px', '100%')},
        auto !important;
}`

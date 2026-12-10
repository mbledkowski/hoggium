// Optional ad and consent-modal blocking for screenshots, from the engines build-blocklists.mjs
import { readFile } from 'node:fs/promises'

import { FiltersEngine, Request } from '@ghostery/adblocker'
import { getDomain } from 'tldts-experimental'

const ENGINE_FOR_OPTION = { blockAds: 'ads', blockConsentModals: 'annoyances' }
const engines = new Map()

export async function loadEngines() {
    for (const name of Object.values(ENGINE_FOR_OPTION)) {
        engines.set(name, FiltersEngine.deserialize(await readFile(new URL(`blocklists/${name}.engine`, import.meta.url))))
    }
}

export const engineFor = (option) => engines.get(ENGINE_FOR_OPTION[option])

export async function enableBlocking(page, enginesToUse) {
    const onRequest = (request) => void intercept(request, enginesToUse)
    const onFrame = (frame) => void injectCosmetics(frame, enginesToUse)
    await page.setRequestInterception(true)
    page.on('request', onRequest)
    page.on('domcontentloaded', () => onFrame(page.mainFrame()))
}

async function intercept(request, enginesToUse) {
    try {
        if (request.isInterceptResolutionHandled()) {
            return
        }
        // The page that was asked for is never blocked, only what it pulls in.
        if (request.isNavigationRequest() && request.frame()?.parentFrame() === null) {
            return void (await request.continue())
        }
        const sourceUrl = request.frame()?.url() ?? ''
        const details = {
            type: request.resourceType().toLowerCase(),
            url: request.url(),
            sourceUrl: /^https?:/i.test(sourceUrl) ? sourceUrl : undefined,
        }
        const blocked = enginesToUse.some((engine) => engine.match(Request.fromRawDetails(details)).match)
        if (blocked) {
            await request.abort('blockedbyclient')
        } else {
            await request.continue()
        }
    } catch {
        // A page that tears a request down mid-decision must not fail the render.
        await request.continue().catch(() => {})
    }
}

// A constructed stylesheet is not subject to the page's CSP, unlike a <style> element.
const adoptStylesheet = (css) => {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
}

async function injectCosmetics(frame, enginesToUse) {
    try {
        const url = frame.url()
        if (!/^https?:/i.test(url)) {
            return
        }
        const { hostname } = new URL(url)
        const domain = getDomain(hostname) ?? hostname
        for (const engine of enginesToUse) {
            // Scriptlets and extended selectors need machinery the page does not have; rules are.
            const { styles } = engine.getCosmeticsFilters({
                url,
                hostname,
                domain,
                getBaseRules: true,
                getRulesFromHostname: true,
                getInjectionRules: false,
                getExtendedRules: false,
                getRulesFromDOM: false,
            })
            if (styles) {
                await frame.evaluate(adoptStylesheet, styles)
            }
        }
    } catch {
        // The page is untrusted and may be gone already; cosmetics are best effort.
    }
}

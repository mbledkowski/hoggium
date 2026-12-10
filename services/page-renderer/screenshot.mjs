import { enableBlocking, engineFor } from './blocklists.mjs'
import { closeBrowser, launchBrowser } from './browser.mjs'
import { acquireSlot, releaseSlot, trackSession, untrackSession } from './capacity.mjs'
import { config } from './config.mjs'
import { RendererError, asResponseError, log } from './errors.mjs'
import { errorBody, sendJson } from './http.mjs'

const MAX_BODY_BYTES = 256 * 1024
// A full-page capture is cut here instead of following a page that never ends.
const MAX_CAPTURE_HEIGHT = 20_000
const CAPTURE_GRACE_MS = 15_000

const REQUEST_OPTIONS = new Set([
    'url',
    'viewport',
    'options',
    'gotoOptions',
    'cookies',
    'blockAds',
    'blockConsentModals',
    'waitForFunction',
    'timeout',
    'bestAttempt',
    'scrollPage',
])
const VIEWPORT_OPTIONS = new Set(['width', 'height', 'deviceScaleFactor', 'isMobile', 'hasTouch', 'isLandscape'])
const IMAGE_OPTIONS = new Set(['fullPage', 'type', 'quality'])
const GOTO_OPTIONS = new Set(['waitUntil', 'timeout', 'referer', 'referrerPolicy'])
const WAIT_FOR_FUNCTION_OPTIONS = new Set(['fn', 'timeout', 'polling'])
const COOKIE_OPTIONS = new Set([
    'name',
    'value',
    'url',
    'domain',
    'path',
    'secure',
    'httpOnly',
    'sameSite',
    'expires',
    'priority',
    'sameParty',
    'sourceScheme',
    'partitionKey',
])
const IMAGE_TYPES = new Set(['jpeg', 'jpg', 'png'])
const WAIT_UNTIL = new Set(['load', 'domcontentloaded', 'networkidle0', 'networkidle2'])
const REFERRER_POLICIES = new Set([
    '',
    'no-referrer',
    'no-referrer-when-downgrade',
    'origin',
    'origin-when-cross-origin',
    'same-origin',
    'strict-origin',
    'strict-origin-when-cross-origin',
    'unsafe-url',
])

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

function invalid(option, reason) {
    return new RendererError(400, 'invalid_option', `${option.slice(0, 64)} ${reason}`)
}

function object(value, label, allowed) {
    if (value === undefined) {
        return {}
    }
    if (!isRecord(value)) {
        throw invalid(label, 'must be an object')
    }
    for (const key of Object.keys(value)) {
        if (!allowed.has(key)) {
            throw invalid(`${label}.${key}`, 'is not supported')
        }
    }
    return value
}

function boolean(value, key, label) {
    if (value === undefined) {
        return false
    }
    if (typeof value !== 'boolean') {
        throw invalid(`${label}.${key}`, 'must be a boolean')
    }
    return value
}

function integer(value, key, label, fallback, min, max) {
    if (value === undefined) {
        return fallback
    }
    if (!Number.isInteger(value) || value < min || value > max) {
        throw invalid(`${label}.${key}`, `must be an integer between ${min} and ${max}`)
    }
    return value
}

function string(value, key, label, maxLength) {
    if (typeof value !== 'string' || value.length > maxLength) {
        throw invalid(`${label}.${key}`, `must be a string of at most ${maxLength} characters`)
    }
    return value
}

function choice(value, key, label, allowed, fallback) {
    if (value === undefined) {
        return fallback
    }
    if (typeof value !== 'string' || !allowed.has(value)) {
        throw invalid(`${label}.${key}`, `must be one of ${[...allowed].filter(Boolean).join(', ')}`)
    }
    return value
}

function parseRequest(body) {
    if (!isRecord(body)) {
        throw invalid('body', 'must be a JSON object')
    }
    for (const key of Object.keys(body)) {
        if (!REQUEST_OPTIONS.has(key)) {
            throw invalid(key, 'is not supported')
        }
    }

    let url
    try {
        url = new URL(string(body.url, 'url', 'body', 8192))
    } catch {
        throw invalid('url', 'must be an absolute http or https URL')
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw invalid('url', 'must be an absolute http or https URL')
    }

    // An explicit timeout, from the body or the ?timeout= query, is the whole request's deadline,
    // as Browserless documents it. Without one, the phase budgets plus capture grace bound it.
    const explicitTimeout = integer(body.timeout, 'timeout', 'body', undefined, 1, config.sessionTimeoutMs)
    const timeout = explicitTimeout ?? config.sessionTimeoutMs
    const bestAttempt = boolean(body.bestAttempt, 'bestAttempt', 'body')

    const viewportOptions = object(body.viewport, 'viewport', VIEWPORT_OPTIONS)
    const viewport = {
        width: integer(viewportOptions.width, 'width', 'viewport', 1920, 1, 10_000),
        height: integer(viewportOptions.height, 'height', 'viewport', 1080, 1, 10_000),
        deviceScaleFactor:
            viewportOptions.deviceScaleFactor === undefined
                ? 1
                : number(viewportOptions.deviceScaleFactor, 'deviceScaleFactor', 'viewport'),
    }
    // Only the non-default emulation flags are passed on: each one reconfigures the device metrics.
    for (const key of ['isMobile', 'hasTouch', 'isLandscape']) {
        if (boolean(viewportOptions[key], key, 'viewport')) {
            viewport[key] = true
        }
    }

    const imageOptions = object(body.options, 'options', IMAGE_OPTIONS)
    const imageType = choice(imageOptions.type, 'type', 'options', IMAGE_TYPES, 'jpeg')
    const type = imageType === 'jpg' ? 'jpeg' : imageType
    const quality = integer(imageOptions.quality, 'quality', 'options', undefined, 0, 100)
    if (quality !== undefined && type !== 'jpeg') {
        throw invalid('options.quality', 'is only valid for jpeg')
    }
    const fullPage = imageOptions.fullPage === undefined ? true : boolean(imageOptions.fullPage, 'fullPage', 'options')

    const gotoOptions = object(body.gotoOptions, 'gotoOptions', GOTO_OPTIONS)
    const goto = {
        waitUntil: choice(gotoOptions.waitUntil, 'waitUntil', 'gotoOptions', WAIT_UNTIL, 'networkidle2'),
        timeout: integer(gotoOptions.timeout, 'timeout', 'gotoOptions', timeout, 1, config.sessionTimeoutMs),
    }
    if (gotoOptions.referer !== undefined) {
        goto.referer = string(gotoOptions.referer, 'referer', 'gotoOptions', 8192)
    }
    if (gotoOptions.referrerPolicy !== undefined) {
        goto.referrerPolicy = choice(gotoOptions.referrerPolicy, 'referrerPolicy', 'gotoOptions', REFERRER_POLICIES)
    }

    let waitForFunction = null
    if (body.waitForFunction !== undefined) {
        const wait = object(body.waitForFunction, 'waitForFunction', WAIT_FOR_FUNCTION_OPTIONS)
        const polling = wait.polling === undefined ? 'raf' : wait.polling
        if (
            polling !== 'raf' &&
            polling !== 'mutation' &&
            !(Number.isInteger(polling) && polling >= 50 && polling <= 60_000)
        ) {
            throw invalid('waitForFunction.polling', 'must be "raf", "mutation" or an interval of at least 50ms')
        }
        waitForFunction = {
            fn: string(wait.fn, 'fn', 'waitForFunction', 65_536),
            timeout: integer(wait.timeout, 'timeout', 'waitForFunction', timeout, 0, config.sessionTimeoutMs),
            polling,
        }
    }

    const cookies = []
    if (body.cookies !== undefined) {
        if (!Array.isArray(body.cookies) || body.cookies.length > 50) {
            throw invalid('cookies', 'must be an array of at most 50 cookies')
        }
        for (const cookie of body.cookies) {
            object(cookie, 'cookies', COOKIE_OPTIONS)
            if (typeof cookie?.name !== 'string' || typeof cookie?.value !== 'string') {
                throw invalid('cookies', 'must contain a name and a value')
            }
            cookies.push(cookie)
        }
    }

    const engines = ['blockAds', 'blockConsentModals']
        .filter((option) => boolean(body[option], option, 'body'))
        .map(engineFor)
    if (engines.some((engine) => engine === undefined)) {
        throw new RendererError(503, 'blocklists_unavailable')
    }

    const budgetMs = goto.timeout + (waitForFunction?.timeout ?? 0) + CAPTURE_GRACE_MS
    return {
        url: url.href,
        viewport,
        type,
        quality,
        fullPage,
        goto,
        waitForFunction,
        cookies,
        engines,
        bestAttempt,
        scrollPage: boolean(body.scrollPage, 'scrollPage', 'body'),
        deadlineMs: explicitTimeout ?? Math.min(budgetMs, config.sessionTimeoutMs),
    }
}

function number(value, key, label) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 16) {
        throw invalid(`${label}.${key}`, 'must be a number above 0 and at most 16')
    }
    return value
}

function abortable(promise, signal) {
    return new Promise((resolve, reject) => {
        let settled = false
        const settle = (fn, value) => {
            if (settled) {
                return
            }
            settled = true
            signal.removeEventListener('abort', onAbort)
            fn(value)
        }
        const onAbort = () => settle(reject, signal.reason)
        if (signal.aborted) {
            // Still attach a noop handler so a late rejection from `promise` is not unhandled.
            promise.then(
                () => {},
                () => {}
            )
            return onAbort()
        }
        signal.addEventListener('abort', onAbort, { once: true })
        promise.then(
            (value) => settle(resolve, value),
            (error) => settle(reject, error)
        )
    })
}

// With bestAttempt a load that fails or times out still yields whatever the page shows; without
// it the same failure is the response. Cancellation by the service is never swallowed.
async function attempt(step, bestAttempt, status, code) {
    try {
        return await step()
    } catch (error) {
        if (error instanceof RendererError || !bestAttempt) {
            throw asResponseError(error, status, code)
        }
        return null
    }
}

// Browserless wraps the waitForFunction string before handing it to Puppeteer: an async body is
// invoked and forced to a truthy result, and a function expression is invoked so the return value
// is what is polled. Plain expressions pass through unchanged.
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor
function wrapWaitFn(fn) {
    if (fn.includes('async') || fn.includes('await')) {
        return new AsyncFunction(`await (${fn})(); return true`)
    }
    if (fn.startsWith('function') || fn.startsWith('()')) {
        return `(${fn})()`
    }
    return fn
}

const contentHeight = (page) =>
    page.evaluate(() =>
        Math.ceil(Math.max(document.documentElement?.scrollHeight ?? 0, document.body?.scrollHeight ?? 0))
    )

async function scrollPage(page, timeout) {
    await page.evaluate(async (deadline) => {
        const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
        let height = -1
        while (height !== document.documentElement.scrollHeight && Date.now() < deadline) {
            height = document.documentElement.scrollHeight
            window.scrollTo(0, height)
            await sleep(200)
        }
        window.scrollTo(0, 0)
    }, Date.now() + timeout)
}

async function render(browser, request, signal) {
    const step = (promise) => abortable(promise, signal)
    const page = await step(browser.newPage())
    if (request.cookies.length) {
        try {
            await step(page.setCookie(...request.cookies))
        } catch (error) {
            throw error instanceof RendererError ? error : invalid('cookies', 'were rejected')
        }
    }
    if (request.engines.length) {
        await step(enableBlocking(page, request.engines))
    }
    await step(page.setViewport(request.viewport))

    const navigation = await attempt(
        () => page.goto(request.url, { ...request.goto, signal }),
        request.bestAttempt,
        502,
        'navigation_failed'
    )
    if (request.waitForFunction) {
        const { fn, polling, timeout } = request.waitForFunction
        await attempt(
            () => page.waitForFunction(wrapWaitFn(fn), { polling, timeout, signal }),
            request.bestAttempt,
            502,
            'wait_failed'
        )
    }
    if (request.scrollPage) {
        await step(scrollPage(page, request.goto.timeout))
    }

    const capture = {
        type: request.type,
        fullPage: request.fullPage,
        captureBeyondViewport: request.fullPage,
    }
    if (request.quality !== undefined) {
        capture.quality = request.quality
    }
    if (request.fullPage && (await step(contentHeight(page))) > MAX_CAPTURE_HEIGHT) {
        Object.assign(capture, {
            fullPage: false,
            clip: {
                x: 0,
                y: 0,
                width: request.viewport.width,
                height: MAX_CAPTURE_HEIGHT,
                scale: 1,
            },
        })
    }
    return {
        image: Buffer.from(await step(page.screenshot(capture))),
        pageStatus: navigation?.status(),
    }
}

// The request body is drained even when over the limit, so the client still gets its 413.
function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = []
        let size = 0
        req.on('data', (chunk) => {
            size += chunk.length
            if (size <= MAX_BODY_BYTES) {
                chunks.push(chunk)
            }
        })
        req.on('end', () => {
            if (size > MAX_BODY_BYTES) {
                reject(new RendererError(413, 'payload_too_large'))
            } else {
                resolve(Buffer.concat(chunks))
            }
        })
        req.on('error', reject)
    })
}

export async function screenshot(req, res) {
    if (req.method !== 'POST') {
        return sendJson(res, 405, { error: 'method_not_allowed' }, { allow: 'POST' })
    }
    let request
    try {
        const body = JSON.parse(await readBody(req))
        // Browserless accepts ?timeout= on the URL; honor it when the body omits timeout.
        const urlTimeout = new URL(req.url, 'http://localhost').searchParams.get('timeout')
        if (body.timeout === undefined && urlTimeout != null && /^\d+$/.test(urlTimeout)) {
            body.timeout = Number(urlTimeout)
        }
        request = parseRequest(body)
    } catch (error) {
        return sendJson(res, error instanceof RendererError ? error.status : 400, errorBody(error))
    }
    if (!acquireSlot()) {
        return sendJson(res, 429, { error: 'at_capacity' })
    }

    const startedAt = Date.now()
    const controller = new AbortController()
    const cancel = (code, status) => {
        if (!controller.signal.aborted) {
            controller.abort(new RendererError(status, code))
        }
    }
    const onClientGone = () => void (!res.writableFinished && cancel('client_disconnected', 499))
    const onShutdown = () => cancel('shutting_down', 503)
    res.on('close', onClientGone)
    trackSession(onShutdown)
    const watchdog = setTimeout(() => cancel('timeout', 504), request.deadlineMs)
    let browser
    try {
        browser = await launchBrowser()
        const { image, pageStatus } = await render(browser, request, controller.signal)
        if (!res.destroyed) {
            res.writeHead(200, {
                'content-type': request.type === 'jpeg' ? 'image/jpeg' : 'image/png',
                'content-length': image.length,
                'cache-control': 'no-store',
                ...(pageStatus !== undefined && {
                    'x-response-code': String(pageStatus),
                }),
            })
            res.end(image)
        }
        log('info', 'screenshot rendered', {
            duration_ms: Date.now() - startedAt,
            width: request.viewport.width,
            page_status: pageStatus,
            best_attempt: request.bestAttempt,
            block_ads: request.engines.includes(engineFor('blockAds')),
            block_consent_modals: request.engines.includes(engineFor('blockConsentModals')),
            cookies: request.cookies.length > 0,
            bytes: image.length,
        })
    } catch (error) {
        const failure = asResponseError(error, 500, 'render_failed')
        log('warning', 'screenshot failed', {
            reason: failure.code,
            detail: failure.detail,
            duration_ms: Date.now() - startedAt,
        })
        if (!res.destroyed) {
            sendJson(res, failure.status, errorBody(failure))
        }
    } finally {
        clearTimeout(watchdog)
        untrackSession(onShutdown)
        res.off('close', onClientGone)
        await closeBrowser(browser)
        releaseSlot()
    }
}

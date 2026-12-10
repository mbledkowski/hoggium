// page-renderer: the Chromium service behind Hoggium image exports (RENDERER_MODE=cdp, a
// Browserless-compatible CDP WebSocket endpoint) and heatmap screenshots (RENDERER_MODE=screenshot,
// a Browserless-compatible POST /screenshot). Each session or request owns one browser.
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

import { loadEngines } from './blocklists.mjs'
import { activeSessions, drain, isDraining } from './capacity.mjs'
import { admitUpgrade, isCdpPath, MAX_MESSAGE_BYTES, startCdpSession, versionInfo } from './cdp.mjs'
import { config, isAuthorized, loadConfig } from './config.mjs'
import { log, reasonFor } from './errors.mjs'
import { sendJson } from './http.mjs'
import { screenshot } from './screenshot.mjs'

try {
    loadConfig()
    if (config.mode === 'screenshot') {
        await loadEngines()
    }
} catch (error) {
    log('error', 'startup failed', { reason: error.message })
    process.exit(1)
}

function handleRequest(req, res) {
    let url
    try {
        url = new URL(req.url ?? '/', 'http://renderer')
    } catch {
        return sendJson(res, 400, { error: 'invalid_request' })
    }
    if (url.pathname === '/healthz') {
        const method = req.method
        if (method !== 'GET' && method !== 'HEAD') {
            return sendJson(res, 405, { error: 'method_not_allowed' }, { allow: 'GET, HEAD' })
        }
        const draining = isDraining()
        return sendJson(res, draining ? 503 : 200, {
            status: draining ? 'draining' : 'ok',
            mode: config.mode,
            sessions: activeSessions(),
            max_sessions: config.maxSessions,
        })
    }
    // Browsers send Origin on every cross-origin call an API could be reached through (fetch,
    // WebSocket, form post); the server-side clients of this service never send one.
    if (req.headers.origin !== undefined) {
        return sendJson(res, 403, { error: 'forbidden' })
    }
    if (!isAuthorized(req, url)) {
        return sendJson(res, 401, { error: 'unauthorized' })
    }
    if (url.pathname === '/screenshot') {
        if (config.mode !== 'screenshot') {
            return sendJson(res, 404, { error: 'not_found' })
        }
        return void screenshot(req, res).catch((error) =>
            log('error', 'screenshot handler failed', { reason: reasonFor(error) })
        )
    }
    if (
        config.mode === 'cdp' &&
        req.method === 'GET' &&
        (isCdpPath(url.pathname) || url.pathname === '/json/version')
    ) {
        return sendJson(res, 200, versionInfo(req.headers.host ?? `127.0.0.1:${config.port}`))
    }
    return sendJson(res, 404, { error: 'not_found' })
}

function rejectUpgrade(socket, status, statusText, error) {
    const body = JSON.stringify({ error })
    socket.end(
        `HTTP/1.1 ${status} ${statusText}\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`
    )
}

const STATUS_TEXT = {
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    429: 'Too Many Requests',
}

const onSessionError = (error) => log('error', 'cdp session failed', { reason: reasonFor(error) })

const server = createServer(
    { requestTimeout: 60_000, headersTimeout: 30_000 },
    (req, res) => void handleRequest(req, res)
)

server.on('error', (error) => {
    log('error', 'listen failed', { reason: error.code })
    process.exit(1)
})
const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
    perMessageDeflate: false,
    clientTracking: false,
})

server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy())
    let decision
    try {
        decision = admitUpgrade(req, new URL(req.url ?? '/', 'http://renderer'))
    } catch {
        decision = { status: 400, error: 'invalid_request' }
    }
    if (decision.error) {
        return rejectUpgrade(socket, decision.status, STATUS_TEXT[decision.status], decision.error)
    }
    wss.handleUpgrade(req, socket, head, (ws) => void startCdpSession(ws, decision.idleTimeoutMs).catch(onSessionError))
})

// Puppeteer can reject in-flight CDP calls when a browser is force-closed; that is teardown, not a
// service failure. Anything else is fatal.
process.on('unhandledRejection', (reason) => {
    if (reasonFor(reason) === 'browser_unavailable') {
        return
    }
    log('error', 'unhandled rejection', { reason: reasonFor(reason) })
})
process.on('uncaughtException', (error) => {
    if (reasonFor(error) === 'browser_unavailable') {
        return
    }
    log('error', 'uncaught exception', { reason: reasonFor(error) })
    process.exit(1)
})

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

function shutdown() {
    if (isDraining()) {
        return
    }
    log('info', 'shutting down', { sessions: activeSessions() })
    drain()
    server.close()
    server.closeIdleConnections()
    const exitWhenIdle = () => {
        if (activeSessions() === 0) {
            process.exit(0)
        }
        setTimeout(exitWhenIdle, 100).unref()
    }
    exitWhenIdle()
    // A browser that refuses to close must not hold the container past its stop grace period.
    setTimeout(() => process.exit(0), 10_000).unref()
}

server.listen(config.port, () => {
    log('info', 'listening', {
        mode: config.mode,
        max_sessions: config.maxSessions,
        session_timeout_ms: config.sessionTimeoutMs,
        proxy: Boolean(config.proxy),
        token_required: config.token !== '',
    })
})

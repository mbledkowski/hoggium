// CDP mode: a client's WebSocket gets its own Chromium and a transparent bridge to its debugging
// endpoint. Messages are forwarded unmodified and unread.
import { WebSocket } from 'ws'

import { closeBrowser, launchBrowser } from './browser.mjs'
import { acquireSlot, releaseSlot, trackSession, untrackSession } from './capacity.mjs'
import { config, isAuthorized, MIN_SESSION_TIMEOUT_MS } from './config.mjs'
import { log, reasonFor } from './errors.mjs'

export const MAX_MESSAGE_BYTES = 256 * 1024 * 1024
// Chromium answers only requests the client has already made, so little is ever buffered. Past the
// high mark the sending peer is paused until the socket drains, in case a client stops reading.
const HIGH_WATER_MARK = 8 * 1024 * 1024
const LOW_WATER_MARK = 1024 * 1024
const CHROMIUM_CONNECT_MS = 10_000

let lastBrowserVersion = null

export const isCdpPath = (pathname) => pathname === '/' || /^\/chromium(\/[^/]*)?$/.test(pathname)

// What a client gets from an HTTP GET on the CDP endpoint (the `/json/version` shape Chromium
// serves): enough for connectOverCDP-style clients, which only read webSocketDebuggerUrl.
export function versionInfo(host) {
    const token = config.token ? `/${encodeURIComponent(config.token)}` : ''
    return {
        Browser: lastBrowserVersion ?? 'Chromium',
        'Protocol-Version': '1.3',
        webSocketDebuggerUrl: `ws://${host}/chromium${token}`,
    }
}

// A session ends after this much silence. The client's `timeout` query can only lower it.
export function sessionTimeoutFrom(url) {
    const raw = url.searchParams.get('timeout')
    if (raw === null) {
        return config.sessionTimeoutMs
    }
    if (!/^\d+$/.test(raw)) {
        return null
    }
    return Math.min(Math.max(Number(raw), MIN_SESSION_TIMEOUT_MS), config.sessionTimeoutMs)
}

class Forwarder {
    constructor(from, to, peerClosed, onActivity, onPeerLost) {
        this.from = from
        this.to = to
        this.peerClosed = peerClosed
        this.onActivity = onActivity
        this.onPeerLost = onPeerLost
        this.messages = 0
        this.paused = false
    }

    attach() {
        this.from.on('message', this.onMessage)
    }

    detach() {
        this.from.off('message', this.onMessage)
        clearTimeout(this.drainTimer)
    }

    onMessage = (data, isBinary) => {
        this.onActivity()
        this.messages += 1
        if (this.to.readyState !== WebSocket.OPEN) {
            return this.onPeerLost(this.peerClosed)
        }
        this.to.send(data, { binary: isBinary }, (error) => {
            if (error) {
                this.onPeerLost(this.peerClosed)
            }
        })
        if (!this.paused && this.to.bufferedAmount > HIGH_WATER_MARK) {
            this.paused = true
            this.from.pause()
            this.waitForDrain()
        }
    }

    waitForDrain = () => {
        this.drainTimer = setTimeout(() => {
            if (this.paused && this.to.readyState === WebSocket.OPEN && this.to.bufferedAmount > LOW_WATER_MARK) {
                return this.waitForDrain()
            }
            this.paused = false
            this.from.resume()
        }, 25)
    }
}

export async function startCdpSession(ws, idleTimeoutMs) {
    const startedAt = Date.now()
    const forwarders = []
    let browser
    let upstream
    let idleTimer
    let connectTimer
    let done = false

    const finish = async (reason) => {
        if (done) {
            return
        }
        done = true
        clearTimeout(idleTimer)
        clearTimeout(connectTimer)
        untrackSession(endNow)
        for (const forwarder of forwarders) {
            forwarder.detach()
        }
        ws.off('close', onClientClose)
        ws.off('error', onClientError)
        upstream?.terminate()
        if (ws.readyState === WebSocket.OPEN) {
            ws.close(1001, 'session ended')
            // Do not wait on a client that never completes the closing handshake.
            setTimeout(() => ws.terminate(), 1000).unref()
        }
        await closeBrowser(browser)
        releaseSlot()
        log('info', 'cdp session ended', {
            reason,
            duration_ms: Date.now() - startedAt,
            client_messages: forwarders[0]?.messages ?? 0,
            chromium_messages: forwarders[1]?.messages ?? 0,
        })
    }
    const endNow = () => void finish('shutting_down')
    const onClientClose = () => void finish('client_closed')
    const onClientError = () => void finish('client_socket_error')
    const touch = () => {
        clearTimeout(idleTimer)
        idleTimer = setTimeout(() => void finish('idle_timeout'), idleTimeoutMs)
    }

    trackSession(endNow)
    ws.on('close', onClientClose)
    ws.on('error', onClientError)

    // Clients often send Browser.getVersion immediately on open; buffer until Chromium's debugger
    // socket is bridged so those messages are not dropped on the floor.
    const pending = []
    const bufferMessage = (data, isBinary) => {
        touch()
        if (pending.length < 32) {
            pending.push([data, isBinary])
        }
    }
    ws.on('message', bufferMessage)

    try {
        browser = await launchBrowser(0)
    } catch (error) {
        log('error', 'chromium launch failed', { reason: reasonFor(error) })
        if (ws.readyState === WebSocket.OPEN) {
            ws.close(1011, 'chromium unavailable')
        }
        await finish('launch_failed')
        return
    }
    if (done) {
        // The client left while Chromium was starting; finish() has already run without a browser.
        return closeBrowser(browser)
    }
    browser.version().then(
        (version) => void (lastBrowserVersion = version),
        () => {}
    )

    upstream = new WebSocket(browser.wsEndpoint(), {
        perMessageDeflate: false,
        maxPayload: MAX_MESSAGE_BYTES,
        // Never forward Origin/Cookie from the client into Chromium's debugger endpoint.
        headers: {},
    })
    upstream.on('error', () => void finish('chromium_socket_error'))
    upstream.on('open', () => {
        if (done) {
            return
        }
        clearTimeout(connectTimer)
        ws.off('message', bufferMessage)
        forwarders.push(
            new Forwarder(ws, upstream, 'chromium_closed', touch, finish),
            new Forwarder(upstream, ws, 'client_closed', touch, finish)
        )
        for (const forwarder of forwarders) {
            forwarder.attach()
        }
        for (const [data, isBinary] of pending) {
            if (upstream.readyState === WebSocket.OPEN) {
                upstream.send(data, { binary: isBinary })
            }
        }
        pending.length = 0
        touch()
    })
    connectTimer = setTimeout(() => void finish('chromium_connect_timeout'), CHROMIUM_CONNECT_MS)
}

// The gates every WebSocket upgrade passes before it becomes a session; a rejected upgrade is
// answered as an HTTP error. CDP is never served in screenshot mode.
export function admitUpgrade(req, url) {
    const reject = (status, error) => ({ status, error })
    if (config.mode !== 'cdp' || !isCdpPath(url.pathname)) {
        return reject(404, 'not_found')
    }
    if (req.headers.origin !== undefined) {
        return reject(403, 'forbidden')
    }
    if (!isAuthorized(req, url)) {
        return reject(401, 'unauthorized')
    }
    const idleTimeoutMs = sessionTimeoutFrom(url)
    if (idleTimeoutMs === null) {
        return reject(400, 'invalid_timeout')
    }
    if (!acquireSlot()) {
        return reject(429, 'at_capacity')
    }
    return { idleTimeoutMs }
}

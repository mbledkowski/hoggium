// Environment contract, read once at startup: a missing or malformed value is a startup failure
// rather than a degraded runtime.
//
// Page traffic in screenshot mode must all leave through RENDERER_PROXY_URL, so nothing bypasses
// the proxy and Chromium is denied name resolution of its own (it can still resolve the proxy).
// cdp mode has no such requirement: the proxy is optional and RENDERER_PROXY_BYPASS lists the hosts
// that are reachable directly, such as the app itself on a network the proxy refuses.
import { createHash, timingSafeEqual } from 'node:crypto'

export class ConfigError extends Error {}

export const config = {}

const PROXY_SCHEMES = new Set(['http', 'https', 'socks', 'socks4', 'socks5'])
export const MIN_SESSION_TIMEOUT_MS = 1000

function intFromEnv(name, fallback, min, max) {
    const raw = process.env[name]
    if (raw === undefined || raw.trim() === '') {
        return fallback
    }
    if (!/^\d+$/.test(raw.trim())) {
        throw new ConfigError(`${name} must be an integer`)
    }
    const value = Number(raw)
    if (value < min || value > max) {
        throw new ConfigError(`${name} must be between ${min} and ${max}`)
    }
    return value
}

function proxyFromEnv(mode) {
    const raw = process.env.RENDERER_PROXY_URL
    if (!raw) {
        if (mode === 'screenshot') {
            throw new ConfigError('RENDERER_PROXY_URL is required in screenshot mode')
        }
        return null
    }
    let url
    try {
        url = new URL(raw.includes('://') ? raw : `http://${raw}`)
    } catch {
        throw new ConfigError('RENDERER_PROXY_URL is not a valid proxy URL')
    }
    const scheme = url.protocol.slice(0, -1)
    if (!url.hostname || !PROXY_SCHEMES.has(scheme)) {
        throw new ConfigError('RENDERER_PROXY_URL must be an http, https, socks4 or socks5 URL with a host')
    }
    if (url.username || url.password) {
        throw new ConfigError('RENDERER_PROXY_URL must not carry credentials')
    }
    const bypass = mode === 'cdp' ? (process.env.RENDERER_PROXY_BYPASS ?? '').trim() : ''
    return {
        // Chromium reads "socks" as socks4, so name the dialect explicitly.
        server: `${scheme === 'socks' ? 'socks5' : scheme}://${url.host}`,
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        bypass,
    }
}

export function loadConfig() {
    const mode = process.env.RENDERER_MODE
    if (mode !== 'cdp' && mode !== 'screenshot') {
        throw new ConfigError('RENDERER_MODE must be "cdp" or "screenshot"')
    }
    const token = process.env.RENDERER_TOKEN ?? ''
    if (/\s/.test(token)) {
        throw new ConfigError('RENDERER_TOKEN must not contain whitespace')
    }
    return Object.assign(config, {
        mode,
        token,
        proxy: proxyFromEnv(mode),
        maxSessions: intFromEnv('RENDERER_MAX_SESSIONS', 2, 1, 16),
        sessionTimeoutMs: intFromEnv('RENDERER_SESSION_TIMEOUT_MS', 180_000, MIN_SESSION_TIMEOUT_MS, 3_600_000),
        port: intFromEnv('PORT', 3000, 1, 65535),
        chromiumPath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    })
}

const sha256 = (value) => createHash('sha256').update(value).digest()

// RENDERER_TOKEN is accepted as a Bearer credential, the `token` query parameter or the last path
// segment of the CDP endpoint. Digesting both sides gives timingSafeEqual equal-length inputs.
export function isAuthorized(req, url) {
    if (config.token === '') {
        return true
    }
    const header = req.headers.authorization
    const bearer = header === undefined ? null : /^Bearer[ \t]+([^ \t]+)[ \t]*$/i.exec(header)
    const candidate = bearer?.[1] ?? cdpTokenFromPath(url) ?? url.searchParams.get('token') ?? ''
    return timingSafeEqual(sha256(candidate), sha256(config.token))
}

export function cdpTokenFromPath(url) {
    const match = /^\/chromium(?:\/([^/]+))?$/.exec(url.pathname)
    if (!match?.[1]) {
        return null
    }
    try {
        return decodeURIComponent(match[1])
    } catch {
        return null
    }
}

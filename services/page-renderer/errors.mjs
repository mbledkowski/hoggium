// Errors that reach an HTTP response. `status` is the response code; `code` and `detail` are the
// only parts of a failure that are logged or returned, because Chromium's own messages embed the
// page URL and query strings routinely carry credentials.
export class RendererError extends Error {
    constructor(status, code, detail) {
        super(code)
        this.name = 'RendererError'
        this.status = status
        this.code = code
        this.detail = detail
    }
}

export function reasonFor(error) {
    if (error instanceof RendererError) {
        return error.code
    }
    if (error?.name === 'TimeoutError') {
        return 'timeout'
    }
    const message = String(error?.message ?? '')
    const netError = /net::(ERR_[A-Z0-9_]+)/.exec(message)
    if (netError) {
        return netError[1].toLowerCase()
    }
    if (error?.name === 'TargetCloseError' || /target closed|browser closed|connection closed/i.test(message)) {
        return 'browser_unavailable'
    }
    return 'error'
}

// Collapses anything thrown while rendering onto a response. A failed step reports `status`/`code`
// with the sanitized reason attached, except for the two causes that read the same everywhere.
export function asResponseError(error, status, code) {
    if (error instanceof RendererError) {
        return error
    }
    const reason = reasonFor(error)
    if (reason === 'timeout') {
        return new RendererError(504, 'timeout')
    }
    if (reason === 'browser_unavailable') {
        return new RendererError(503, 'browser_unavailable')
    }
    return new RendererError(status, code, reason)
}

// One JSON object per line on stdout. Call sites pass structured fields only: no page URL, token or
// error message, for the reason given on RendererError.
export function log(level, msg, fields) {
    process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields })}\n`)
}

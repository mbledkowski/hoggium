import { RendererError } from './errors.mjs'

export function sendJson(res, status, body, headers) {
    if (res.destroyed) {
        return
    }
    const payload = JSON.stringify(body)
    res.writeHead(status, {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(payload),
        'cache-control': 'no-store',
        ...headers,
    })
    res.end(payload)
}

export const errorBody = (error) => {
    if (!(error instanceof RendererError)) {
        return { error: 'invalid_json' }
    }
    return error.detail ? { error: error.code, reason: error.detail } : { error: error.code }
}

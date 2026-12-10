import cors from 'cors'

const toOrigin = (entry: string): string => {
    const trimmed = entry.trim()
    try {
        return new URL(trimmed).origin
    } catch {
        return trimmed.replace(/\/+$/, '')
    }
}

export const parseAllowedOrigins = (raw: string | null | undefined): Set<string> => {
    const origins = new Set<string>()
    for (const entry of (raw ?? '').split(',')) {
        if (!entry.trim()) {
            continue
        }
        origins.add(toOrigin(entry))
    }
    return origins
}

export interface CorsMiddlewareOptions {
    siteUrl?: string | null
    allowedOrigins?: string | null
}

/**
 * CORS for this instance's own HTTP APIs: only the instance's origin and the
 * origins an operator explicitly configured may make credentialed requests.
 * Origins are matched exactly, so a subdomain or a look-alike suffix is not
 * enough. Requests without an `Origin` header (curl, mobile apps, server-to-
 * server) are allowed through, as they always were.
 *
 * SDK capture has its own CORS policy on the capture service; this middleware
 * only covers the APIs served by this process.
 */
export const createCorsMiddleware = (options: CorsMiddlewareOptions = {}) => {
    const allowed = new Set<string>()
    const siteUrl = options.siteUrl?.trim()
    if (siteUrl) {
        allowed.add(toOrigin(siteUrl))
    }
    for (const origin of parseAllowedOrigins(options.allowedOrigins)) {
        allowed.add(origin)
    }

    return cors({
        origin: (origin: string | undefined, callback) => {
            // Allow requests with no origin (like mobile apps or curl requests)
            if (!origin) {
                return callback(null, true)
            }

            if (allowed.has(origin)) {
                return callback(null, true)
            }

            // Reject other origins
            return callback(new Error('Not allowed by CORS'))
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    })
}

import { getBackendHost } from 'lib/utils/oauthClient'

import { inStorybook } from './dom'
import { getAppContext } from './getAppContext'

/**
 * Resolve a backend-served asset path (e.g. `/uploaded_media/<id>`) to a full URL. These resources
 * live on the backend, not the SPA bundle's origin — so in OAuth mode, where the app runs against a
 * remote instance, prefix that instance's host. Same-origin (session) mode returns the path unchanged.
 * Already-absolute URLs and `data:` URIs pass through untouched.
 */
export function backendAssetUrl(path: string): string {
    if (/^(https?:|data:)/.test(path)) {
        return path
    }
    const backendHost = getBackendHost()
    return backendHost ? `${backendHost}${path}` : path
}

/** The capture and API origin is this instance's own origin. SDK wire protocol is unchanged. */
export function apiHostOrigin(appOrigin: string = window.location.origin): string {
    return appOrigin
}

/**
 * The livestream service on this deployment, when one is configured. Hobby points it at
 * `https://<domain>/livestream`; the dev stack runs it on localhost. No hosted fallback exists.
 */
export function liveEventsHostOrigin(): string | null {
    if (inStorybook()) {
        return 'http://localhost:6006'
    }
    return getAppContext()?.livestream_host || null
}

/** Public webhooks are served by this instance. */
export function publicWebhooksHostOrigin(): string | null {
    return window.location.origin
}

import * as Crypto from 'expo-crypto'
import { Linking } from 'react-native'

import { useAuthStore } from '@/auth/authStore'
import { configuredAppLinkHosts } from './environment'
import { HANDOFF_PARAM, handoffMarker, isMobileHandoffUrl, takeHandoff } from '../../shared/handoffProtocol'
import { track, trackWhenReady } from './analytics'
import { webLinkTarget } from './deepLinkKind'
import { isInternalBuild } from './environment'
import { openInAppBrowser } from './inAppBrowser'

function enabled(): boolean {
    return isInternalBuild && process.env.EXPO_PUBLIC_POSTHOG_HANDOFF === '1'
}

export function receiveSessionHandoff(path: string): string {
    try {
        const url = new URL(path)
        if (!isMobileHandoffUrl(url)) {
            return path
        }
        const id = takeHandoff(url, Date.now())
        if (id && enabled()) {
            trackWhenReady('mobile_session_handoff_received', { handoff_id: id, session_continuity: 'correlated' })
        }
        return url.toString()
    } catch {
        return path
    }
}

function withHandoff(path: string): string {
    try {
        const url = new URL(path)
        const { status, host, projectId } = useAuthStore.getState()
        if (
            status === 'signed_in' &&
            host &&
            projectId !== null &&
            url.protocol === 'https:' &&
            url.origin === new URL(host).origin &&
            !url.username &&
            !url.password &&
            !url.hash &&
            url.pathname.startsWith(`/project/${projectId}/`)
        ) {
            const id = Crypto.randomUUID()
            url.hash = new URLSearchParams({ [HANDOFF_PARAM]: handoffMarker(id, Date.now()) }).toString()
            track('mobile_session_handoff_started', { handoff_id: id, session_continuity: 'correlated' })
            return url.toString()
        }
    } catch {
        // Navigation still works when a URL cannot participate in the experiment.
    }
    return path
}

// Only the signed-in host or hosts configured in EXPO_PUBLIC_APP_LINK_HOSTS are associated with this app.
function opensInThisApp(path: string): boolean {
    try {
        const { origin, host } = new URL(path)
        const signedInHost = useAuthStore.getState().host
        const matchesSignedIn = signedInHost ? new URL(signedInHost).origin === origin : false
        const matchesConfigured = configuredAppLinkHosts().includes(host.toLowerCase())
        return (matchesSignedIn || matchesConfigured) && !!webLinkTarget(path)?.startsWith('/report/')
    } catch {
        return false
    }
}

export function openPostHogUrl(path: string): Promise<unknown> {
    const target = enabled() ? withHandoff(path) : path
    if (opensInThisApp(target)) {
        // The system browser would hand this link straight back to the app. Without an in-app browser it still opens.
        return openInAppBrowser(target).catch(() => Linking.openURL(target))
    }
    return Linking.openURL(target)
}

import { Platform } from 'react-native'

import { isLoopbackHost } from '@/lib/environment'

export type RegionId = 'custom'

export function defaultInstanceHost(): string {
    const configured = process.env.EXPO_PUBLIC_HOGGIUM_HOST?.trim()
    if (configured) {
        return configured
    }
    return Platform.OS === 'android' ? 'http://10.0.2.2:8010' : 'http://localhost:8010'
}

export const DEFAULT_CUSTOM_CLIENT_ID = process.env.EXPO_PUBLIC_OAUTH_CLIENT_ID?.trim() ?? ''

export function regionForHost(_host: string): RegionId {
    return 'custom'
}

export type HostValidation = { ok: true; host: string } | { ok: false; error: string }

// Loopback and Android emulator host aliases are allowed over plain HTTP for local instances; remote hosts require HTTPS.
export function validateHost(input: string, allowLoopbackHttp = true): HostValidation {
    const trimmed = input.trim().replace(/\/+$/, '')
    if (!trimmed) {
        return { ok: false, error: 'Enter the address of your Hoggium instance.' }
    }
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    let url: URL
    try {
        url = new URL(withScheme)
    } catch {
        return { ok: false, error: 'That does not look like a web address. Try something like hoggium.example.com.' }
    }
    if (!url.hostname) {
        return { ok: false, error: 'That does not look like a web address. Try something like hoggium.example.com.' }
    }
    if (url.protocol === 'http:' && !(allowLoopbackHttp && isLoopbackHost(url.hostname))) {
        return {
            ok: false,
            error: allowLoopbackHttp
                ? 'Use an https address. Plain http only works for localhost or the Android emulator host.'
                : 'Use an https address, for example https://hoggium.example.com.',
        }
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        return { ok: false, error: 'Use an https address, for example https://hoggium.example.com.' }
    }
    return { ok: true, host: `${url.protocol}//${url.host}` }
}

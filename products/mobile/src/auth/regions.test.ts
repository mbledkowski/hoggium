import { Platform } from 'react-native'

import { defaultInstanceHost, validateHost } from './regions'

describe('regions', () => {
    const originalHost = process.env.EXPO_PUBLIC_HOGGIUM_HOST
    const originalPlatform = Platform.OS

    afterEach(() => {
        if (originalHost === undefined) {
            delete process.env.EXPO_PUBLIC_HOGGIUM_HOST
        } else {
            process.env.EXPO_PUBLIC_HOGGIUM_HOST = originalHost
        }
        Platform.OS = originalPlatform
    })

    test('defaults to localhost on iOS/web and 10.0.2.2 on Android emulator', () => {
        delete process.env.EXPO_PUBLIC_HOGGIUM_HOST
        Platform.OS = 'ios'
        expect(defaultInstanceHost()).toBe('http://localhost:8010')
        Platform.OS = 'android'
        expect(defaultInstanceHost()).toBe('http://10.0.2.2:8010')
    })

    test('prefers operator-configured EXPO_PUBLIC_HOGGIUM_HOST', () => {
        process.env.EXPO_PUBLIC_HOGGIUM_HOST = ' https://hoggium.example.com '
        expect(defaultInstanceHost()).toBe('https://hoggium.example.com')
    })

    test.each([
        ['hoggium.example.com', 'https://hoggium.example.com'],
        ['https://hoggium.example.com/project/2/', 'https://hoggium.example.com'],
        ['http://localhost:8010', 'http://localhost:8010'],
        ['http://127.0.0.1:8000', 'http://127.0.0.1:8000'],
        ['http://[::1]:8010', 'http://[::1]:8010'],
        ['http://[0:0:0:0:0:0:0:1]:8010', 'http://[::1]:8010'],
        ['http://10.0.2.2:8010', 'http://10.0.2.2:8010'],
    ])('accepts %s as %s', (input, host) => {
        expect(validateHost(input)).toEqual({ ok: true, host })
    })

    test.each([
        ['an empty value', '  '],
        ['plain http to a remote host', 'http://hoggium.example.com'],
        ['another loopback address outside the native allowlist', 'http://127.0.0.2:8010'],
        ['a localhost subdomain', 'http://app.localhost:8010'],
        ['an IPv4-mapped IPv6 address', 'http://[::ffff:127.0.0.1]:8010'],
        ['a non-web scheme', 'ftp://hoggium.example.com'],
        ['a script URL', 'javascript:alert(1)'],
    ])('rejects %s', (_name, input) => {
        expect(validateHost(input)).toMatchObject({ ok: false })
    })

    test.each([
        ['http://localhost:8010', false],
        ['http://10.0.2.2:8010', false],
        ['https://hoggium.example.com', true],
    ])('when allowLoopbackHttp is false, %s is accepted: %s', (input, ok) => {
        expect(validateHost(input, false)).toMatchObject({ ok })
    })
})

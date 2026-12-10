import { describe, expect, test } from 'bun:test'

import { catalogUrl, compareVersions } from './api-catalog'
import { parseHost } from './host'

describe('catalogUrl', () => {
    test.each([
        ['http://localhost:8010', 'http://localhost:8010/api/cli/catalog.json'],
        ['https://ph.example.com/posthog', 'https://ph.example.com/posthog/api/cli/catalog.json'],
        ['https://hoggium.example.test', 'https://hoggium.example.test/api/cli/catalog.json'],
    ])('asks the configured host at %s for its own catalog', (host, expected) => {
        expect(catalogUrl(parseHost(host))).toBe(expected)
    })
})

describe('compareVersions', () => {
    test.each([
        ['1.0.0-alpha.0', '1.0.0-alpha.-', -1],
        ['1.0.0-alpha.9', '1.0.0-alpha.10', -1],
        ['1.0.0-alpha', '1.0.0-alpha.1', -1],
        ['1.0.0-Beta', '1.0.0-alpha', -1],
        ['1.0.0-rc.1', '1.0.0', -1],
        ['1.2.0', '1.10.0', -1],
        ['1.0.0+build.5', '1.0.0', 0],
        ['1.0.0-alpha..0', '1.0.0', undefined],
        ['1.0.0-alpha.01', '1.0.0', undefined],
        ['01.0.0', '1.0.0', undefined],
    ])('orders %s against %s', (a, b, expected) => {
        expect(compareVersions(a, b)).toBe(expected)
    })
})

import { join } from 'path'

import { GeoIPService } from './geoip'

const PINNED_FIXTURE_PATH = join(__dirname, '..', '..', '..', '..', 'share', 'test-fixtures', 'GeoLite2-City-Test.mmdb')

describe('GeoLite2 pinned fixture lookups', () => {
    it('resolves known IPv4 and IPv6 fixture addresses without a sidecar file', async () => {
        const service = new GeoIPService(PINNED_FIXTURE_PATH, 'optional')
        const geoip = await service.get()

        expect(geoip.isAvailable).toBe(true)
        expect(geoip.city('216.160.83.56')).toMatchObject({
            country: { isoCode: 'US' },
            city: { names: { en: 'Milton' } },
            postal: { code: '98354' },
        })
        expect(geoip.city('89.160.20.129')).toMatchObject({
            country: { isoCode: 'SE' },
            city: { names: { en: 'Linköping' } },
        })
        expect(geoip.city('2.125.160.216')).toMatchObject({
            country: { isoCode: 'GB' },
            city: { names: { en: 'Boxford' } },
            postal: { code: 'OX1' },
        })
        expect(geoip.city('2001:218::1')).toMatchObject({
            country: { isoCode: 'JP' },
        })
    })

    it('omits lookups cleanly when the optional MMDB file is absent', async () => {
        const service = new GeoIPService(join(__dirname, 'does-not-exist-GeoLite2-City.mmdb'), 'optional')
        const geoip = await service.get()

        expect(geoip.isAvailable).toBe(false)
        expect(service.mmdbSource).toEqual({ kind: 'disabled' })
        expect(geoip.city('216.160.83.56')).toBeNull()
    })
})

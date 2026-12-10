import supertest from 'supertest'
import express from 'ultimate-express'

import { createCorsMiddleware, parseAllowedOrigins } from './cors'

const SITE_URL = 'https://app.hoggium.test'

const makeApp = (options: { siteUrl?: string; allowedOrigins?: string }) => {
    const app = express()
    app.use(createCorsMiddleware(options))
    app.get('/api/projects/@current', (_req, res) => {
        res.status(200).json({ ok: true })
    })
    return app
}

describe('CORS middleware', () => {
    const app = makeApp({
        siteUrl: SITE_URL,
        allowedOrigins: 'https://extra.example.com/, https://second.example.com',
    })

    it.each([SITE_URL, 'https://extra.example.com', 'https://second.example.com'])(
        'allows the configured origin %s',
        async (origin) => {
            const response = await supertest(app).get('/api/projects/@current').set('Origin', origin)

            expect(response.status).toBe(200)
            expect(response.headers['access-control-allow-origin']).toBe(origin)
            expect(response.headers['access-control-allow-credentials']).toBe('true')
        }
    )

    it.each([
        // a hosted Hoggium app origin is a third party once the operator has not configured it
        'https://us.posthog.com',
        // exact host matching: a look-alike suffix or another subdomain is not the instance
        'https://app.hoggium.test.evil.com',
        'https://evil.hoggium.test',
        'https://unconfigured.example.com',
    ])('rejects the unconfigured origin %s', async (origin) => {
        const response = await supertest(app).get('/api/projects/@current').set('Origin', origin)

        expect(response.headers['access-control-allow-origin']).toBeUndefined()
        expect(response.status).not.toBe(200)
    })

    it('allows requests that carry no Origin header', async () => {
        const response = await supertest(app).get('/api/projects/@current')

        expect(response.status).toBe(200)
    })

    it('allows no origin at all when nothing is configured', async () => {
        const response = await supertest(makeApp({})).get('/api/projects/@current').set('Origin', SITE_URL)

        expect(response.headers['access-control-allow-origin']).toBeUndefined()
    })
})

describe('parseAllowedOrigins', () => {
    it('trims entries, drops blanks and normalises to the serialised origin', () => {
        expect([...parseAllowedOrigins(' https://a.example.com/ ,, https://b.example.com:8443/path , ')]).toEqual([
            'https://a.example.com',
            'https://b.example.com:8443',
        ])
    })

    it('returns an empty set for the empty string', () => {
        expect(parseAllowedOrigins('').size).toBe(0)
    })
})

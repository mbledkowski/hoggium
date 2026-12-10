import { parseJSON } from '~/common/utils/json-parse'

import { Team } from '../../types'
import {
    SELF_LOOP_DEPTH_PROPERTY,
    canCarrySelfLoopDepth,
    extractRequestApiKey,
    getSelfLoopDepth,
    injectSelfLoopDepth,
    isInstanceIngestUrl,
    isSelfReferentialIngestFetch,
    selfLoopIngestHosts,
} from './self-loop-guard'

// Synthetic, non-production values. OWN_TOKEN is the project the destination runs in;
// OTHER_TOKEN is a different project (legitimate cross-project replication).
const OWN_TOKEN = 'phc_synthetic_own_0000000000000000'
const OTHER_TOKEN = 'phc_synthetic_other_111111111111111'

const TEAM: Pick<Team, 'api_token'> = {
    api_token: OWN_TOKEN,
}

// Synthetic instance origins: SITE_URL and CAPTURE_INTERNAL_URL. Both are this instance, so an
// ingest path on either one re-enters the pipeline.
const SITE_ORIGIN = 'https://app.hoggium.test'
const CAPTURE_ORIGIN = 'https://ingest.hoggium.test'
const INGEST_HOSTS = selfLoopIngestHosts(SITE_ORIGIN, CAPTURE_ORIGIN)

const INGEST_URL = `${CAPTURE_ORIGIN}/capture/`
const BATCH_URL = `${SITE_ORIGIN}/batch/`
const LOGS_URL = `${SITE_ORIGIN}/i/v1/logs`
const V1_URL = `${CAPTURE_ORIGIN}/i/v1/analytics/events`
const V1_AI_URL = `${SITE_ORIGIN}/i/v1/ai/events`
const API_URL = `${SITE_ORIGIN}/api/projects/100/insights/`
const EXTERNAL_URL = 'https://external.example.com/webhook'

const captureBody = (event: string, properties: Record<string, unknown> = {}, apiKey = OWN_TOKEN): string =>
    JSON.stringify({ api_key: apiKey, event, distinct_id: 'synthetic_user_1', properties })

// The shape a replicator posts to /batch/ - the primary real self-loop case.
const batchBody = (events: string[], apiKey = OWN_TOKEN): string =>
    JSON.stringify({
        api_key: apiKey,
        historical_migration: false,
        batch: events.map((event) => ({ event, distinct_id: 'synthetic_user_1', properties: {} })),
    })

const v1Body = (events: string[]): string =>
    JSON.stringify({
        created_at: '2026-01-01T00:00:00Z',
        batch: events.map((event, i) => ({
            event,
            uuid: `0190f3a2-0000-7000-8000-00000000000${i}`,
            distinct_id: 'synthetic_user_1',
            timestamp: '2026-01-01T00:00:00Z',
            properties: {},
            options: { process_person_profile: false },
        })),
    })

const arrayBody = (tokens: (string | null)[], where: 'token' | 'properties' = 'token'): string =>
    JSON.stringify(
        tokens.map((token, i) =>
            where === 'token'
                ? { token, event: `e${i}`, distinct_id: 'synthetic_user_1', properties: {} }
                : { event: `e${i}`, distinct_id: 'synthetic_user_1', properties: { token } }
        )
    )

const bearer = (token: string): Record<string, string> => ({ Authorization: `Bearer ${token}` })

const detect = (overrides: { url?: string; body?: string | null; headers?: Record<string, string> }): boolean =>
    isSelfReferentialIngestFetch({
        url: overrides.url ?? INGEST_URL,
        body: overrides.body === undefined ? captureBody('replicated_event') : overrides.body,
        headers: overrides.headers,
        team: TEAM,
        ingestHosts: INGEST_HOSTS,
    })

describe('self-loop-guard', () => {
    describe('isInstanceIngestUrl', () => {
        it.each([
            [`${CAPTURE_ORIGIN}/capture/`, true],
            [`${CAPTURE_ORIGIN}/capture`, true],
            [`${SITE_ORIGIN}/batch/`, true],
            [`${CAPTURE_ORIGIN}/e/`, true],
            [`${CAPTURE_ORIGIN}/track/`, true],
            [`${CAPTURE_ORIGIN}/i/v0/e/`, true],
            [`${CAPTURE_ORIGIN}/capture/?api_key=abc`, true],
            [`${CAPTURE_ORIGIN}/i/v1/analytics/events`, true],
            [`${CAPTURE_ORIGIN}/i/v1/analytics/events/`, true],
            [`${SITE_ORIGIN}/i/v1/ai/events`, true],
            // the host is matched port-agnostically, so a differently-published port still counts
            ['https://ingest.hoggium.test:8443/capture', true],
            // observability + REST endpoints are NOT ingestion - cannot form a loop
            [`${SITE_ORIGIN}/i/v1/logs`, false],
            [`${SITE_ORIGIN}/api/projects/100/insights/`, false],
            [`${SITE_ORIGIN}/decide`, false],
            // a hosted Hoggium host is a third party once the operator has not configured it
            ['https://us.i.posthog.com/capture/', false],
            // third-party and look-alike hosts
            ['https://external.example.com/capture', false],
            ['https://app.hoggium.test.evil.com/capture', false],
            ['https://evil.hoggium.test/capture', false],
            ['https://nothoggium.test/capture', false],
            ['not a url', false],
        ])('classifies %s as ingest=%s', (url, expected) => {
            expect(isInstanceIngestUrl(url, INGEST_HOSTS)).toBe(expected)
        })

        it('matches nothing when no instance origin is configured', () => {
            expect(isInstanceIngestUrl(`${CAPTURE_ORIGIN}/capture/`, selfLoopIngestHosts())).toBe(false)
        })

        describe('selfLoopIngestHosts', () => {
            it('reduces configured origins to lowercase hostnames and ignores blanks and non-URLs', () => {
                expect(
                    [...selfLoopIngestHosts('https://App.Hoggium.Test/some/path', '', null, undefined, 'not a url')]
                ).toEqual(['app.hoggium.test'])
            })
        })
    })

    describe('extractRequestApiKey', () => {
        it('reads the top-level api_key field', () => {
            expect(extractRequestApiKey(captureBody('e'), INGEST_URL)).toBe(OWN_TOKEN)
        })

        it.each(['token', '$token', 'api_token'])('reads the top-level %s field', (field) => {
            expect(extractRequestApiKey(JSON.stringify({ [field]: OWN_TOKEN }), INGEST_URL)).toBe(OWN_TOKEN)
        })

        it('reads the api_key query parameter when body has none', () => {
            expect(extractRequestApiKey('', `${INGEST_URL}?api_key=${OWN_TOKEN}`)).toBe(OWN_TOKEN)
        })

        it('reads the top-level api_key from a batch body (the replicator shape)', () => {
            expect(extractRequestApiKey(batchBody(['e1', 'e2']), INGEST_URL)).toBe(OWN_TOKEN)
        })

        it('does NOT treat $lib_token in event properties as the request credential', () => {
            // The SDK auto-attaches the team token as $lib_token on event properties. That
            // is metadata, not an intent to ingest as the project - it must not be matched.
            const body = JSON.stringify({ event: 'ticket_updated', properties: { $lib_token: OWN_TOKEN } })
            expect(extractRequestApiKey(body, API_URL)).toBeNull()
        })

        it('returns null for an unparseable body and no query token', () => {
            expect(extractRequestApiKey('not-json{{', INGEST_URL)).toBeNull()
        })
    })

    describe('isSelfReferentialIngestFetch', () => {
        // The `false` rows double as the incident regression matrix: cross-project tokens,
        // $lib_token SDK metadata, REST/observability endpoints, and substring matches must
        // never be flagged.
        it.each([
            { case: 'capture to ingest endpoint with the project own token', args: {}, expected: true },
            {
                case: 'batch replicator posting to /batch/ with the project own token',
                args: { url: BATCH_URL, body: batchBody(['e1', 'e2']) },
                expected: true,
            },
            {
                case: 'project own token on the URL query string',
                args: { url: `${INGEST_URL}?api_key=${OWN_TOKEN}`, body: '' },
                expected: true,
            },
            {
                case: 'batch posting to /batch/ with a different project token',
                args: { url: BATCH_URL, body: batchBody(['e1', 'e2'], OTHER_TOKEN) },
                expected: false,
            },
            { case: 'external (third-party) fetch', args: { url: EXTERNAL_URL }, expected: false },
            { case: 'observability logs endpoint (not ingestion)', args: { url: LOGS_URL }, expected: false },
            {
                case: 'workflow step posting to a REST API endpoint (with $lib_token in body)',
                args: { url: API_URL, body: JSON.stringify({ status: 'open', properties: { $lib_token: OWN_TOKEN } }) },
                expected: false,
            },
            {
                case: 'cross-project replication (different project token)',
                args: { body: captureBody('any_event', {}, OTHER_TOKEN) },
                expected: false,
            },
            {
                case: 'team token only as $lib_token, not the api_key',
                args: { body: JSON.stringify({ event: 'alpha', properties: { $lib_token: OWN_TOKEN } }) },
                expected: false,
            },
            {
                case: 'team token a substring of an unrelated field',
                args: { body: JSON.stringify({ event: 'alpha', properties: { ref: `${OWN_TOKEN}_extra` } }) },
                expected: false,
            },
            {
                case: 'ingest fetch carrying no credential at all',
                args: { body: JSON.stringify({ event: 'alpha' }) },
                expected: false,
            },
            {
                case: 'posthog-js array body with the project own token on each event',
                args: { url: `${CAPTURE_ORIGIN}/e/`, body: arrayBody([OWN_TOKEN, OWN_TOKEN]) },
                expected: true,
            },
            {
                case: 'array body with the project own token only in properties.token',
                args: { url: `${CAPTURE_ORIGIN}/e/`, body: arrayBody([OWN_TOKEN, OWN_TOKEN], 'properties') },
                expected: true,
            },
            {
                case: 'array body where only some events carry the project own token',
                args: { url: `${CAPTURE_ORIGIN}/e/`, body: arrayBody([OWN_TOKEN, null]) },
                expected: true,
            },
            {
                case: 'array body whose only other token is on a $performance_event, which capture drops first',
                args: {
                    url: `${CAPTURE_ORIGIN}/e/`,
                    body: JSON.stringify([
                        { token: OWN_TOKEN, event: 'e0', distinct_id: 'synthetic_user_1', properties: {} },
                        { token: OTHER_TOKEN, event: '$performance_event', distinct_id: 'synthetic_user_1' },
                    ]),
                },
                expected: true,
            },
            {
                case: 'array body mixing the project own token and another, which capture rejects',
                args: { url: `${CAPTURE_ORIGIN}/e/`, body: arrayBody([OWN_TOKEN, OTHER_TOKEN]) },
                expected: false,
            },
            {
                case: 'array body with a different project token',
                args: { url: `${CAPTURE_ORIGIN}/e/`, body: arrayBody([OTHER_TOKEN]) },
                expected: false,
            },
            {
                case: 'single event with the project own token only in properties.token',
                args: { body: JSON.stringify({ event: 'alpha', properties: { token: OWN_TOKEN } }) },
                expected: true,
            },
            {
                case: 'single event with an api_token, which capture ignores, beside the project own properties.token',
                args: {
                    body: JSON.stringify({
                        api_token: OTHER_TOKEN,
                        event: 'alpha',
                        properties: { token: OWN_TOKEN },
                    }),
                },
                expected: true,
            },
            {
                case: 'array body with the project own token on one event and an api_token on another',
                args: {
                    url: `${CAPTURE_ORIGIN}/e/`,
                    body: JSON.stringify([
                        { token: OWN_TOKEN, event: 'e0', distinct_id: 'synthetic_user_1', properties: {} },
                        { api_token: OTHER_TOKEN, event: 'e1', distinct_id: 'synthetic_user_1', properties: {} },
                    ]),
                },
                expected: true,
            },
            {
                case: 'v1 batch with the project own token as a Bearer header',
                args: { url: V1_URL, body: v1Body(['e1', 'e2']), headers: bearer(OWN_TOKEN) },
                expected: true,
            },
            {
                case: 'v1 AI endpoint with the project own token as a Bearer header',
                args: { url: V1_AI_URL, body: v1Body(['$ai_generation']), headers: bearer(OWN_TOKEN) },
                expected: true,
            },
            {
                case: 'v1 with a lowercase header name and Bearer scheme, as capture accepts',
                args: { url: V1_URL, body: v1Body(['e1']), headers: { authorization: `bearer  ${OWN_TOKEN} ` } },
                expected: true,
            },
            {
                case: 'v1 with a different project token',
                args: { url: V1_URL, body: v1Body(['e1']), headers: bearer(OTHER_TOKEN) },
                expected: false,
            },
            {
                case: 'v1 with no Authorization header',
                args: { url: V1_URL, body: v1Body(['e1']) },
                expected: false,
            },
            {
                case: 'v1 with a non-Bearer scheme, which capture rejects',
                args: { url: V1_URL, body: v1Body(['e1']), headers: { Authorization: `Basic ${OWN_TOKEN}` } },
                expected: false,
            },
            {
                case: 'v1 with the project own token only in the body, which capture v1 ignores',
                args: { url: V1_URL, body: captureBody('e', {}, OWN_TOKEN) },
                expected: false,
            },
            {
                case: 'a hosted PostHog ingest host that is not configured as this instance',
                args: { url: 'https://us.i.posthog.com/capture/', body: captureBody('replicated_event') },
                expected: false,
            },
            {
                case: 'legacy capture with the project own token only in an Authorization header',
                args: { body: JSON.stringify({ event: 'alpha' }), headers: bearer(OWN_TOKEN) },
                expected: false,
            },
        ])('returns $expected for: $case', ({ args, expected }) => {
            expect(detect(args)).toBe(expected)
        })
    })

    describe('canCarrySelfLoopDepth', () => {
        const positionalEvent = [
            'e',
            '0190f3a2-0000-7000-8000-000000000000',
            'synthetic_user_1',
            't',
            null,
            null,
            {},
            {},
        ]

        it.each([
            { case: 'v1 batch of event objects', url: V1_URL, body: v1Body(['e1', 'e2']), expected: true },
            { case: 'v1 empty batch', url: V1_AI_URL, body: v1Body([]), expected: true },
            {
                case: 'v1 batch holding an event as a positional array',
                url: V1_URL,
                body: JSON.stringify({ created_at: 't', batch: [positionalEvent] }),
                expected: false,
            },
            {
                case: 'v1 batch written as a positional array',
                url: V1_URL,
                body: JSON.stringify(['t', false, null, parseJSON(v1Body(['e1'])).batch]),
                expected: false,
            },
            { case: 'v1 body that is not JSON', url: V1_URL, body: 'not json', expected: false },
            { case: 'v1 request with no body', url: V1_URL, body: null, expected: false },
            { case: 'legacy posthog-js array body', url: INGEST_URL, body: arrayBody([OWN_TOKEN]), expected: true },
            { case: 'legacy body that is not JSON', url: INGEST_URL, body: 'not json', expected: true },
        ])('$case -> $expected', ({ url, body, expected }) => {
            expect(canCarrySelfLoopDepth(url, body, INGEST_HOSTS)).toBe(expected)
        })
    })

    describe('getSelfLoopDepth / injectSelfLoopDepth (per-function)', () => {
        const FN = '019c6797-f409-0000-6b4c-d452176ca3c8'
        const OTHER_FN = '019d9077-abe4-0000-cd1e-be1d3ab0289f'

        it("stamps this function's depth onto a single-event body, preserving existing properties", () => {
            const props = parseJSON(
                injectSelfLoopDepth(captureBody('alpha', { foo: 'bar' }), FN, 3) as string
            ).properties
            expect(props.foo).toBe('bar')
            expect(props[SELF_LOOP_DEPTH_PROPERTY]).toEqual({ [FN]: 3 })
        })

        it.each([
            { case: 'legacy batch', body: batchBody(['a', 'b']), entries: (parsed: any) => parsed.batch },
            { case: 'capture v1 batch', body: v1Body(['a', 'b']), entries: (parsed: any) => parsed.batch },
            { case: 'posthog-js array', body: arrayBody([OWN_TOKEN, OWN_TOKEN]), entries: (parsed: any) => parsed },
        ])("stamps this function's depth onto every entry of a $case body", ({ body, entries }) => {
            const before = entries(parseJSON(body))
            const after = entries(parseJSON(injectSelfLoopDepth(body, FN, 5) as string))
            expect(after.map((e: any) => e.properties[SELF_LOOP_DEPTH_PROPERTY][FN])).toEqual([5, 5])
            expect(after.map((e: any) => [e.options, e.token])).toEqual(before.map((e: any) => [e.options, e.token]))
        })

        it("preserves other functions' depths in the map - only its own entry is touched", () => {
            const seeded = JSON.stringify({
                api_key: OWN_TOKEN,
                event: 'alpha',
                properties: { [SELF_LOOP_DEPTH_PROPERTY]: { [OTHER_FN]: 7 } },
            })
            expect(
                parseJSON(injectSelfLoopDepth(seeded, FN, 1) as string).properties[SELF_LOOP_DEPTH_PROPERTY]
            ).toEqual({
                [OTHER_FN]: 7,
                [FN]: 1,
            })
        })

        it('round-trips: reads back the depth it stamped for the same function', () => {
            const props = parseJSON(injectSelfLoopDepth(captureBody('alpha'), FN, 4) as string).properties
            expect(getSelfLoopDepth(props, FN)).toBe(4)
        })

        // A seeded array passes a naive object check but JSON.stringify drops the stamped key,
        // which would let the loop run uncapped. The array must be discarded for a real map.
        it('replaces a seeded array depth map with a real object that survives serialization', () => {
            const seeded = JSON.stringify({
                api_key: OWN_TOKEN,
                event: 'alpha',
                properties: { [SELF_LOOP_DEPTH_PROPERTY]: [1, 2, 3] },
            })
            const props = parseJSON(injectSelfLoopDepth(seeded, FN, 1) as string).properties
            expect(props[SELF_LOOP_DEPTH_PROPERTY]).toEqual({ [FN]: 1 })
            expect(getSelfLoopDepth(props, FN)).toBe(1)
        })

        // The cross-block regression: a destination is bounded ONLY by its own re-entries.
        // A huge depth for a *different* function must read as 0 for ours, so a deep chain of
        // unrelated functions can never trip the guard for a legitimately-running destination.
        it.each([
            { case: 'no depth map at all', properties: {}, expected: 0 },
            {
                case: 'a different function deep in the map (cross-block case)',
                properties: { [SELF_LOOP_DEPTH_PROPERTY]: { [OTHER_FN]: 50 } },
                expected: 0,
            },
            { case: 'malformed (non-object) map', properties: { [SELF_LOOP_DEPTH_PROPERTY]: 9 }, expected: 0 },
            { case: 'this function present', properties: { [SELF_LOOP_DEPTH_PROPERTY]: { [FN]: 6 } }, expected: 6 },
            // Untrusted input: a project owner can seed these on the event to try to delay the cap.
            {
                case: 'a seeded negative depth (bypass attempt) clamps to 0',
                properties: { [SELF_LOOP_DEPTH_PROPERTY]: { [FN]: -999 } },
                expected: 0,
            },
            {
                case: 'a non-finite depth is ignored',
                properties: { [SELF_LOOP_DEPTH_PROPERTY]: { [FN]: Infinity } },
                expected: 0,
            },
            {
                case: 'a fractional depth floors to an integer',
                properties: { [SELF_LOOP_DEPTH_PROPERTY]: { [FN]: 6.9 } },
                expected: 6,
            },
            {
                case: 'an array map (bypass attempt) reads as 0',
                properties: { [SELF_LOOP_DEPTH_PROPERTY]: [] },
                expected: 0,
            },
        ])('getSelfLoopDepth: $case -> $expected', ({ properties, expected }) => {
            expect(getSelfLoopDepth(properties as Record<string, unknown>, FN)).toBe(expected)
        })

        it.each([
            { case: 'unparseable', body: 'not-json{{' },
            { case: 'empty string', body: '' },
            { case: 'null', body: null },
        ])('returns a non-capture body unchanged: $case', ({ body }) => {
            expect(injectSelfLoopDepth(body, FN, 1)).toBe(body)
        })
    })
})

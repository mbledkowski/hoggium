import api from 'lib/api'
import { FEATURE_FLAGS } from 'lib/constants'
import { featureFlagLogic } from 'lib/logic/featureFlagLogic'

import { initKeaTests } from '~/test/init'
import type { AppContext } from '~/types'

import { liveUserCountLogic } from './liveUserCountLogic'

describe('liveUserCountLogic', () => {
    const originalFetch = global.fetch
    let originalAppContext: AppContext | undefined

    beforeEach(() => {
        originalAppContext = window.POSTHOG_APP_CONTEXT
        jest.useFakeTimers()
        initKeaTests()
        jest.spyOn(api, 'queryHogQL').mockResolvedValue({ results: [[5]] } as any)
        global.fetch = jest.fn().mockResolvedValue({ json: () => Promise.resolve({ users_on_product: 7 }) })
    })

    afterEach(() => {
        jest.useRealTimers()
        global.fetch = originalFetch
        window.POSTHOG_APP_CONTEXT = originalAppContext
    })

    it.each([
        {
            host: 'https://example.test/livestream',
            expectedUrl: 'https://example.test/livestream/stats',
            expectedCount: 7,
        },
        { host: undefined, expectedUrl: null, expectedCount: 5 },
    ])(
        'polls legacy stats after LIVESTREAM_HOGQL turns off only if a host is configured ($host)',
        async ({ host, expectedUrl, expectedCount }) => {
            window.POSTHOG_APP_CONTEXT = { ...window.POSTHOG_APP_CONTEXT, livestream_host: host } as AppContext
            featureFlagLogic.actions.setFeatureFlags([FEATURE_FLAGS.LIVESTREAM_HOGQL], {
                [FEATURE_FLAGS.LIVESTREAM_HOGQL]: true,
            })
            const logic = liveUserCountLogic({ pollIntervalMs: 30000 })
            logic.mount()
            await jest.advanceTimersByTimeAsync(0)
            expect(logic.values.liveUserCount).toBe(5)

            const fetchMock = jest.mocked(global.fetch)
            fetchMock.mockClear()
            featureFlagLogic.actions.setFeatureFlags([], { [FEATURE_FLAGS.LIVESTREAM_HOGQL]: false })
            await jest.advanceTimersByTimeAsync(0)
            expect(logic.values.liveUserCount).toBe(expectedCount)
            expect(fetchMock).toHaveBeenCalledTimes(expectedUrl ? 1 : 0)

            await jest.advanceTimersByTimeAsync(60000)
            expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(
                expectedUrl ? [expectedUrl, expectedUrl, expectedUrl] : []
            )
        }
    )
})

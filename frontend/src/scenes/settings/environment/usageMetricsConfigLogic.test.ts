import { expectLogic } from 'kea-test-utils'

import { preflightLogic } from 'lib/logic/preflightLogic'

import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import { PreflightStatus } from '~/types'

import { usageMetricsConfigLogic } from './usageMetricsConfigLogic'

describe('usageMetricsConfigLogic', () => {
    let metricsRequest: jest.Mock

    beforeEach(() => {
        metricsRequest = jest.fn(() => [200, { count: 0, results: [], next: null, previous: null }])
        useMocks({
            get: { '/api/projects/:team_id/groups_types/0/metrics': metricsRequest },
        })
    })

    it.each([true, false])('loads usage metrics only when proprietary features are available=%s', async (available) => {
        initKeaTests()
        // Lazy reducers only exist once mounted, so mount before dispatching the preflight result.
        preflightLogic.mount()
        await expectLogic(preflightLogic).toDispatchActions(['loadPreflightSuccess'])
        preflightLogic.actions.loadPreflightSuccess({
            proprietary_features_available: available,
        } as PreflightStatus)
        const logic = usageMetricsConfigLogic()
        logic.mount()

        expect(logic.values.usageMetrics).toEqual([])
        await expectLogic(logic).toFinishAllListeners()

        expect(metricsRequest).toHaveBeenCalledTimes(available ? 1 : 0)
    })
})

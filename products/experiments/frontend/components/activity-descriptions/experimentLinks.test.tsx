import '@testing-library/jest-dom'

import { cleanup, render, screen } from '@testing-library/react'
import { Provider } from 'kea'

import { preflightLogic } from 'lib/logic/preflightLogic'

import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import type { PreflightStatus } from '~/types'

import { nameOrLinkToExperiment } from './experimentChangeDescription'
import { nameOrLinkToSharedMetric } from './sharedMetricChangeDescription'

describe('experiment activity links', () => {
    beforeEach(() => {
        initKeaTests()
        useMocks({})
    })

    afterEach(cleanup)

    it('disables experiment and shared metric links when unavailable', () => {
        preflightLogic.mount()
        preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: false } as PreflightStatus)
        render(
            <Provider>
                {nameOrLinkToExperiment('An experiment', '1')}
                {nameOrLinkToSharedMetric('A metric', '2')}
            </Provider>
        )
        expect(screen.getByText('An experiment')).toBeDisabled()
        expect(screen.getByText('A metric')).toBeDisabled()
    })
})

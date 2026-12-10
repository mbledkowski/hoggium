import '@testing-library/jest-dom'

import { cleanup, render, screen } from '@testing-library/react'
import { Provider } from 'kea'

import api from 'lib/api'
import { PROPRIETARY_FEATURE_UNAVAILABLE_REASON, preflightLogic } from 'lib/logic/preflightLogic'

import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import type { FeatureFlagType, PreflightStatus } from '~/types'

import { ExperimentsTab } from './FeatureFlagExperimentsTab'

describe('ExperimentsTab', () => {
    beforeEach(() => {
        initKeaTests()
        useMocks({})
    })

    afterEach(cleanup)

    it('does not load experiments when they are unavailable', () => {
        preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: false } as PreflightStatus)
        const get = jest.spyOn(api, 'get')

        render(
            <Provider>
                <ExperimentsTab featureFlag={{ id: 1, key: 'flag' } as FeatureFlagType} />
            </Provider>
        )

        expect(screen.getByText(PROPRIETARY_FEATURE_UNAVAILABLE_REASON)).toBeInTheDocument()
        expect(get).not.toHaveBeenCalledWith(expect.stringContaining('/experiments/'))
        get.mockRestore()
    })
})

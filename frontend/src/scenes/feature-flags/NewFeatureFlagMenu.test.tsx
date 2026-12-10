import '@testing-library/jest-dom'

import { cleanup, render, screen } from '@testing-library/react'
import { Provider } from 'kea'

import { preflightLogic } from 'lib/logic/preflightLogic'

import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import type { PreflightStatus } from '~/types'

import { OverlayForNewFeatureFlagMenu } from './NewFeatureFlagMenu'

describe('new feature flag menu', () => {
    beforeEach(() => {
        initKeaTests()
        useMocks({})
    })

    afterEach(cleanup)

    it('disables the experiment entry when experiments are unavailable', () => {
        preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: false } as PreflightStatus)
        render(
            <Provider>
                <OverlayForNewFeatureFlagMenu />
            </Provider>
        )
        expect(screen.getByText('Experiment').closest('[aria-disabled]')).toHaveAttribute('aria-disabled', 'true')
    })
})

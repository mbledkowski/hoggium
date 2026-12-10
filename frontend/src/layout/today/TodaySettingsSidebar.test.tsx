import { MOCK_DEFAULT_ORGANIZATION } from 'lib/api.mock'

import '@testing-library/jest-dom'

import { cleanup, render } from '@testing-library/react'

import { preflightLogic } from 'lib/logic/preflightLogic'
import { organizationLogic } from 'scenes/organizationLogic'
import { settingsLogic } from 'scenes/settings/settingsLogic'

import { initKeaTests } from '~/test/init'
import { PreflightStatus } from '~/types'

import { TodaySettingsSidebar } from './TodaySettingsSidebar'

describe('TodaySettingsSidebar', () => {
    afterEach(cleanup)

    it.each([false, true])(
        'lists a proprietary section as disabled only when proprietary features are available=%s',
        (available) => {
            initKeaTests()
            organizationLogic.actions.loadCurrentOrganizationSuccess(MOCK_DEFAULT_ORGANIZATION)
            preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: available } as PreflightStatus)
            const logic = settingsLogic({ logicKey: 'settingsScene' })
            logic.mount()
            logic.actions.setNavLevel('organization')

            render(<TodaySettingsSidebar />)

            // pinned: autocapture data-attr shared with the settings page nav
            const control = document.querySelector('[data-attr="settings-menu-item-organization-ssf"]')
            expect(control).not.toBeNull()
            if (available) {
                expect(control).toHaveAttribute('href', expect.stringContaining('/settings/organization-ssf'))
                expect(control).not.toHaveAttribute('aria-disabled', 'true')
            } else {
                expect(control).toHaveAttribute('aria-disabled', 'true')
                expect(control).not.toHaveAttribute('href')
            }
        }
    )
})

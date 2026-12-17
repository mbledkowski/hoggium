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

    const renderSidebar = (available: boolean): Element | null => {
        initKeaTests()
        organizationLogic.actions.loadCurrentOrganizationSuccess(MOCK_DEFAULT_ORGANIZATION)
        preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: available } as PreflightStatus)
        const logic = settingsLogic({ logicKey: 'settingsScene' })
        logic.mount()
        logic.actions.setNavLevel('organization')

        render(<TodaySettingsSidebar />)

        // pinned: autocapture data-attr shared with the settings page nav
        return document.querySelector('[data-attr="settings-menu-item-organization-ssf"]')
    }

    afterEach(() => {
        jest.replaceProperty(process.env, 'NODE_ENV', 'test')
    })

    it('links a proprietary section when proprietary features are available', () => {
        const control = renderSidebar(true)
        expect(control).not.toBeNull()
        expect(control).toHaveAttribute('href', expect.stringContaining('/settings/organization-ssf'))
        expect(control).not.toHaveAttribute('aria-disabled', 'true')
    })

    it('lists an unavailable proprietary section as disabled in a development build', () => {
        jest.replaceProperty(process.env, 'NODE_ENV', 'development')
        const control = renderSidebar(false)
        expect(control).not.toBeNull()
        expect(control).toHaveAttribute('aria-disabled', 'true')
        expect(control).not.toHaveAttribute('href')
    })

    it('omits an unavailable proprietary section from a production build', () => {
        jest.replaceProperty(process.env, 'NODE_ENV', 'production')
        expect(renderSidebar(false)).toBeNull()
    })
})

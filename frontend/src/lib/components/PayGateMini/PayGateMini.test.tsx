import { MOCK_DEFAULT_ORGANIZATION, MOCK_DEFAULT_USER } from 'lib/api.mock'

import '@testing-library/jest-dom'

import { cleanup, render, screen } from '@testing-library/react'
import { expectLogic } from 'kea-test-utils'

import { billingLogic } from 'lib/logic/billing/billingLogic'
import { userLogic } from 'scenes/userLogic'

import preflightJson from '~/mocks/fixtures/_preflight.json'
import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import { AvailableFeature } from '~/types'

import { PayGateMini } from './PayGateMini'

const UNAVAILABLE_REASON = 'This feature is unavailable on this installation'

describe('PayGateMini', () => {
    beforeEach(() => {
        useMocks({
            get: {
                '/_preflight': [200, { ...preflightJson, proprietary_features_available: false }],
                // An installation without the proprietary components has no billing API.
                '/api/organizations/:organization_id/billing/': [404, {}],
            },
        })
        initKeaTests()
        userLogic.actions.loadUserSuccess({
            ...MOCK_DEFAULT_USER,
            organization: {
                ...MOCK_DEFAULT_ORGANIZATION,
                available_product_features: [],
            },
        })
    })

    afterEach(cleanup)

    it('shows only the unavailable reason for a feature the backend refuses', async () => {
        render(
            <PayGateMini feature={AvailableFeature.IP_RESTRICTIONS} docsLink="https://posthog.com/docs">
                The feature itself
            </PayGateMini>
        )
        await expectLogic(billingLogic).toFinishAllListeners()

        expect(await screen.findByText(UNAVAILABLE_REASON)).toBeInTheDocument()
        expect(screen.queryByText('The feature itself')).not.toBeInTheDocument()
        const panel = document.querySelector('.PayGateMini')
        expect(panel).toHaveTextContent(UNAVAILABLE_REASON)
        expect(panel?.querySelector('button, a, [role="button"]')).toBeNull()
    })

    it('shows the feature itself for a feature the backend does not refuse', async () => {
        render(<PayGateMini feature={AvailableFeature.SUBSCRIPTIONS}>The feature itself</PayGateMini>)
        await expectLogic(billingLogic).toFinishAllListeners()

        expect(await screen.findByText('The feature itself')).toBeInTheDocument()
        expect(screen.queryByText(UNAVAILABLE_REASON)).not.toBeInTheDocument()
    })
})

import { MOCK_DEFAULT_ORGANIZATION, MOCK_DEFAULT_USER } from 'lib/api.mock'

/* oxlint-disable react-hooks/rules-of-hooks -- useMocks is a test helper, not a React hook */
import { expectLogic } from 'kea-test-utils'

import { billingLogic } from 'lib/logic/billing/billingLogic'
import { PROPRIETARY_FEATURE_UNAVAILABLE_REASON, preflightLogic } from 'lib/logic/preflightLogic'
import { paymentEntryLogic } from 'scenes/billing/paymentEntryLogic'
import { userLogic } from 'scenes/userLogic'

import { billingJson } from '~/mocks/fixtures/_billing'
import preflightJson from '~/mocks/fixtures/_preflight.json'
import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import { AvailableFeature, BillingProductV2Type, BillingProvider, BillingType, type UserType } from '~/types'

import type { payGateMiniLogicType } from './payGateMiniLogic'
import { payGateMiniLogic } from './payGateMiniLogic'

describe('payGateMiniLogic', () => {
    it.each<{
        name: string
        billing: Partial<BillingType>
        expected: { isPaymentEntryFlow: boolean; ctaDisabledReason: string | null }
    }>([
        {
            name: 'disables the payment entry button when a partner manages billing',
            billing: {
                customer_id: '',
                subscription_level: 'free',
                billing_managed_by_partner: { partner_name: 'Example Partner' },
            },
            expected: {
                isPaymentEntryFlow: true,
                ctaDisabledReason: 'Billing for this organization is managed by Example Partner.',
            },
        },
        {
            name: 'keeps the link to the billing page enabled when a partner manages billing',
            billing: {
                customer_id: '',
                subscription_level: 'paid',
                billing_managed_by_partner: { partner_name: 'Example Partner' },
            },
            expected: { isPaymentEntryFlow: false, ctaDisabledReason: null },
        },
        {
            name: 'disables the payment entry button when Vercel manages billing without an active subscription',
            billing: {
                subscription_level: 'free',
                has_active_subscription: false,
                billing_provider: BillingProvider.Vercel,
            },
            expected: {
                isPaymentEntryFlow: true,
                ctaDisabledReason:
                    'Billing for this organization is managed by Vercel. Contact your instance administrator to change your plan.',
            },
        },
    ])('$name', async ({ billing, expected }) => {
        useMocks({
            get: {
                '/_preflight': [200, { ...preflightJson, cloud: true }],
                '/api/organizations/:organization_id/billing/': [200, { ...billingJson, ...billing }],
            },
        })
        initKeaTests()
        await expectLogic(preflightLogic).toFinishAllListeners()
        billingLogic.mount()
        await expectLogic(billingLogic, () => billingLogic.actions.loadBilling()).toFinishAllListeners()
        const logic = payGateMiniLogic({ feature: AvailableFeature.SUBSCRIPTIONS })
        logic.mount()

        expect(logic.values).toMatchObject({
            gateVariant: 'add-card',
            ...expected,
        })
    })

    it('starts the payment entry flow for the gated product and the current page after the gate closes', async () => {
        useMocks({
            get: {
                '/_preflight': [200, { ...preflightJson, cloud: true }],
                '/api/organizations/:organization_id/billing/': [
                    200,
                    { ...billingJson, customer_id: '', subscription_level: 'free' },
                ],
            },
        })
        initKeaTests()
        await expectLogic(preflightLogic).toFinishAllListeners()
        billingLogic.mount()
        await expectLogic(billingLogic, () => billingLogic.actions.loadBilling()).toFinishAllListeners()
        const logic = payGateMiniLogic({ feature: AvailableFeature.SUBSCRIPTIONS })
        logic.mount()
        const product = logic.values.productWithFeature as BillingProductV2Type
        window.history.pushState({}, '', '/project/1/insights?tab=all')

        await expectLogic(paymentEntryLogic, () => {
            logic.actions.startPaymentEntryFlow()
            logic.unmount()
        }).toDispatchActions([
            (action) =>
                paymentEntryLogic.isMounted() &&
                action.type === paymentEntryLogic.actionTypes.startPaymentEntryFlow &&
                action.payload.product === product &&
                action.payload.redirectPath === '/project/1/insights?tab=all',
        ])
    })

    describe('without proprietary features', () => {
        const unavailablePreflight = {
            ...preflightJson,
            is_debug: false,
            proprietary_features_available: false,
        }
        const userWithFeatures = (available_product_features: { key: AvailableFeature; name: string }[]): UserType => ({
            ...MOCK_DEFAULT_USER,
            organization: {
                ...MOCK_DEFAULT_ORGANIZATION,
                available_product_features: available_product_features,
            },
        })

        async function mountGate(
            feature: AvailableFeature,
            preflight: object,
            availableProductFeatures: { key: AvailableFeature; name: string }[]
        ): Promise<payGateMiniLogicType> {
            useMocks({
                get: {
                    '/_preflight': [200, preflight],
                    // An installation without the proprietary components has no billing API.
                    '/api/organizations/:organization_id/billing/': [404, {}],
                },
            })
            initKeaTests()
            userLogic.actions.loadUserSuccess(userWithFeatures(availableProductFeatures))
            const logic = payGateMiniLogic({ feature })
            logic.mount()
            await expectLogic(preflightLogic).toFinishAllListeners()
            await expectLogic(logic).toFinishAllListeners()
            await expectLogic(billingLogic).toFinishAllListeners()
            return logic
        }

        it('gates a backend-enforced feature the organization lacks', async () => {
            const logic = await mountGate(AvailableFeature.IP_RESTRICTIONS, unavailablePreflight, [])

            expect(logic.values).toMatchObject({
                unavailableReason: PROPRIETARY_FEATURE_UNAVAILABLE_REASON,
                isGated: true,
                billing: null,
            })
        })

        it('does not gate a backend-enforced feature the organization has', async () => {
            const logic = await mountGate(AvailableFeature.IP_RESTRICTIONS, unavailablePreflight, [
                { key: AvailableFeature.IP_RESTRICTIONS, name: 'IP restrictions' },
            ])

            expect(logic.values).toMatchObject({
                unavailableReason: null,
                isGated: false,
            })
        })

        it('does not gate a feature the backend does not enforce, and offers no call to action', async () => {
            const logic = await mountGate(AvailableFeature.SUBSCRIPTIONS, unavailablePreflight, [])

            expect(logic.values).toMatchObject({
                unavailableReason: null,
                isGated: false,
                billing: null,
                gateVariant: 'move-to-cloud',
                ctaLink: undefined,
                ctaDisabledReason: PROPRIETARY_FEATURE_UNAVAILABLE_REASON,
                ctaLabel: 'Unavailable',
            })
        })

        it('links no call to action to PostHog Cloud signup', async () => {
            const logic = await mountGate(AvailableFeature.SUBSCRIPTIONS, { ...preflightJson, is_debug: false }, [])

            expect(logic.values).toMatchObject({
                gateVariant: 'move-to-cloud',
                ctaLink: undefined,
            })
        })
    })
})

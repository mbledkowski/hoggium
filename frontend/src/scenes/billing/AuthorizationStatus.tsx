import { useActions, useValues } from 'kea'

import { LemonBanner, LemonButton, SpinnerOverlay } from '@posthog/lemon-ui'

import { FeatureUnavailable } from 'lib/components/FeatureUnavailable/FeatureUnavailable'
import { useOnMountEffect } from 'lib/hooks/useOnMountEffect'
import { preflightLogic, PROPRIETARY_FEATURE_UNAVAILABLE_REASON } from 'lib/logic/preflightLogic'
import { urls } from 'scenes/urls'

import { PaymentCompletion } from './PaymentCompletion'
import { paymentEntryLogic } from './paymentEntryLogic'

// note(@zach): this page is only used when a payment method is entered into the payment entry modal
// that requires the user to be redirect to another url, this is where they get redirected back to
export const AuthorizationStatus = (): JSX.Element => {
    const { pollAuthorizationStatus } = useActions(paymentEntryLogic)
    const { apiError, stripeError, completedPaymentOrganization } = useValues(paymentEntryLogic)
    const { proprietaryFeaturesAvailable, proprietaryFeaturesDisabledReason } = useValues(preflightLogic)
    useOnMountEffect(() => {
        if (!preflightLogic.values.proprietaryFeaturesAvailable) {
            return
        }
        pollAuthorizationStatus()
    })

    if (!proprietaryFeaturesAvailable) {
        return (
            <FeatureUnavailable
                title="Billing authorization"
                reason={proprietaryFeaturesDisabledReason ?? PROPRIETARY_FEATURE_UNAVAILABLE_REASON}
            />
        )
    }

    if (completedPaymentOrganization) {
        return <PaymentCompletion />
    }
    if (apiError || stripeError) {
        return (
            <LemonBanner type="error">
                <p>{apiError || stripeError}</p>
                <LemonButton to={urls.organizationBilling()} type="primary">
                    Return to billing
                </LemonButton>
            </LemonBanner>
        )
    }
    return <SpinnerOverlay sceneLevel />
}

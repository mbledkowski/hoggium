import { useActions, useValues } from 'kea'

import { useOnMountEffect } from 'lib/hooks/useOnMountEffect'
import { LemonButton, LemonButtonProps } from 'lib/lemon-ui/LemonButton'
import { billingLogic } from 'lib/logic/billing/billingLogic'
import { preflightLogic } from 'lib/logic/preflightLogic'
import { eventUsageLogic } from 'lib/utils/eventUsageLogic'

export function BillingUpgradeCTA({ children, disabledReason, ...props }: LemonButtonProps): JSX.Element {
    const { reportBillingCTAShown } = useActions(eventUsageLogic)
    const { selfServeBillingDisabledReason } = useValues(billingLogic)
    const { proprietaryFeaturesDisabledReason } = useValues(preflightLogic)
    useOnMountEffect(reportBillingCTAShown)

    return (
        <LemonButton
            {...props}
            to={proprietaryFeaturesDisabledReason ? undefined : props.to}
            onClick={proprietaryFeaturesDisabledReason ? undefined : props.onClick}
            disabledReason={proprietaryFeaturesDisabledReason || selfServeBillingDisabledReason || disabledReason}
        >
            {children}
        </LemonButton>
    )
}

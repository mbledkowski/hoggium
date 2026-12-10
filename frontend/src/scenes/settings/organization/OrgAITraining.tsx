import { useActions, useValues } from 'kea'

import { IconExternal } from '@posthog/icons'
import { LemonButton, LemonSwitch } from '@posthog/lemon-ui'

import { useRestrictedArea } from 'lib/components/RestrictedArea'
import { OrganizationMembershipLevel } from 'lib/constants'
import { useFeatureFlag } from 'lib/hooks/useFeatureFlag'
import { organizationLogic } from 'scenes/organizationLogic'

import { AI_TRAINING_URL } from './aiTrainingConstants'
import { ORG_ADMIN_REQUIRED_TOOLTIP } from './organizationSettingsConstants'
import { QuillOrganizationAITrainingOptOut } from './QuillOrganizationAITrainingOptOut'

function AITrainingDescription({ isLocked }: { isLocked: boolean }): JSX.Element {
    if (isLocked) {
        return (
            <p className="mb-2 text-sm text-secondary">
                Your organization's internal AI training preference is fixed by your contract and cannot be changed.
                Please contact your instance administrator if you need to discuss this.
            </p>
        )
    }

    return (
        <div className="mb-2 text-sm text-secondary">
            <p>
                Enable Hoggium to use anonymized aggregated data to train AI features that benefit all Hoggium
                customers. <strong>Your and your customers' data stays with Hoggium.</strong>
            </p>
            <p className="mt-2">Opting out means that you cannot access certain AI features.</p>
        </div>
    )
}

export function OrganizationAITrainingOptOut(): JSX.Element {
    const { currentOrganization, currentOrganizationLoading } = useValues(organizationLogic)
    const { updateOrganization } = useActions(organizationLogic)

    const restrictionReason = useRestrictedArea({ minimumAccessLevel: OrganizationMembershipLevel.Admin })
    const todayRailNav = useFeatureFlag('TODAY_RAIL_NAV')
    const isLocked = !!currentOrganization?.is_ai_training_locked

    const disabledReason = isLocked
        ? 'Please contact your instance administrator to change this setting.'
        : restrictionReason
          ? ORG_ADMIN_REQUIRED_TOOLTIP
          : undefined

    const checked = !!currentOrganization?.is_ai_training_opted_in

    const handleChange = (value: boolean): void => {
        updateOrganization({ is_ai_training_opted_in: value })
    }

    if (todayRailNav) {
        return (
            <QuillOrganizationAITrainingOptOut
                isLocked={isLocked}
                checked={checked}
                loading={currentOrganizationLoading}
                disabledReason={disabledReason}
                onCheckedChange={handleChange}
            />
        )
    }

    return (
        <div className="max-w-160">
            <AITrainingDescription isLocked={isLocked} />
            <div className="my-4">
                <LemonSwitch
                    label="Enable AI training on anonymized data"
                    data-attr="organization-ai-training-opt-in"
                    onChange={handleChange}
                    checked={checked}
                    disabledReason={disabledReason}
                    loading={currentOrganizationLoading}
                    bordered
                />
            </div>
            <LemonButton type="primary" className="inline-block" sideIcon={<IconExternal />} to={AI_TRAINING_URL}>
                What's this?
            </LemonButton>
        </div>
    )
}

import { useValues } from 'kea'

import { IconShieldExclamation } from '@posthog/icons'
import { LemonCard } from '@posthog/lemon-ui'

import { SupportModalButton } from 'scenes/authentication/shared/SupportModalButton'
import { organizationLogic } from 'scenes/organizationLogic'
import { SceneExport } from 'scenes/sceneTypes'

export const scene: SceneExport = {
    component: OrganizationDeactivated,
    logic: organizationLogic,
}

export function OrganizationDeactivated(): JSX.Element {
    const { isNotActiveReason } = useValues(organizationLogic)

    return (
        <div className="max-w-[600px] mx-auto px-2 py-8">
            <LemonCard>
                <div className="flex flex-col gap-4 items-center text-center">
                    <IconShieldExclamation className="text-5xl text-danger" />
                    <h3>Your organization has been deactivated. {isNotActiveReason}</h3>
                    <SupportModalButton kind="support" billingIssue label="Contact your instance administrator" />
                </div>
            </LemonCard>
        </div>
    )
}

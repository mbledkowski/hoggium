import { useValues } from 'kea'

import { LemonSkeleton } from '@posthog/lemon-ui'

import { FeatureUnavailable } from 'lib/components/FeatureUnavailable/FeatureUnavailable'
import { preflightLogic } from 'lib/logic/preflightLogic'
import { teamLogic } from 'scenes/teamLogic'

import { SidePanelPaneHeader } from '../../components/SidePanelPaneHeader'
import { SidePanelContentContainer } from '../../SidePanelContentContainer'
import { AccessControlDetailContent } from './ResourceAccessControlsV2/AccessControlDetail'
import { accessControlsLogic } from './ResourceAccessControlsV2/accessControlsLogic'
import type { AccessDetailSubjectScope } from './ResourceAccessControlsV2/accessDetailLogic'
/**
 * Access detail for a single member or role, shown in the side panel instead of taking over the
 * settings page. Opened with `openSidePanel(SidePanelTab.AccessDetail, 'member:<id>' | 'role:<id>')`.
 * Which subject to show, and loading the member/role lists it reads from, live in accessControlsLogic
 * (`activePanelSubject`) — this component only renders.
 */
export const SidePanelAccessDetail = (): JSX.Element => {
    const { currentTeam } = useValues(teamLogic)

    // Mounting accessControlsLogic before the team loads would key it on "undefined" and fire
    // requests at api/projects/undefined/...
    if (!currentTeam) {
        return (
            <div className="flex flex-col overflow-hidden grow">
                <SidePanelContentContainer>
                    <SidePanelPaneHeader title="Access control" />
                    <div className="px-3 py-2">
                        <LemonSkeleton className="h-24 w-full" />
                    </div>
                </SidePanelContentContainer>
            </div>
        )
    }
    return <SidePanelAccessDetailForProject projectId={`${currentTeam.id}`} />
}

function SidePanelAccessDetailForProject({ projectId }: { projectId: string }): JSX.Element {
    const logic = accessControlsLogic({ projectId })
    const { panelEntry, panelEntryLoading, activePanelSubject } = useValues(logic)
    const { proprietaryFeaturesAvailable, proprietaryFeaturesDisabledReason } = useValues(preflightLogic)

    const scopeType: AccessDetailSubjectScope = activePanelSubject?.scopeType ?? 'member'
    const subjectId = activePanelSubject?.subjectId

    if (!proprietaryFeaturesAvailable) {
        return (
            <div className="flex flex-col overflow-hidden grow">
                <SidePanelContentContainer>
                    <SidePanelPaneHeader title="Access control" />
                    <div className="p-4">
                        <FeatureUnavailable
                            title="Access control"
                            reason={
                                proprietaryFeaturesDisabledReason ?? 'This feature is unavailable on this installation'
                            }
                        />
                    </div>
                </SidePanelContentContainer>
            </div>
        )
    }

    return (
        <div className="flex flex-col overflow-hidden grow">
            <SidePanelContentContainer>
                <SidePanelPaneHeader title="Access control" />
                {!subjectId ? (
                    <div className="mx-auto p-8 max-w-160 mt-8 text-center">
                        <h2>Nothing selected</h2>
                        <p>Select a specific member or role to view and edit their access permissions.</p>
                    </div>
                ) : (
                    <div className="px-3 py-2 space-y-6">
                        {panelEntry ? (
                            <AccessControlDetailContent
                                projectId={projectId}
                                scopeType={scopeType}
                                entry={panelEntry}
                            />
                        ) : panelEntryLoading ? (
                            <LemonSkeleton className="h-24 w-full" />
                        ) : (
                            <p className="text-secondary">
                                {scopeType === 'role'
                                    ? 'Role'
                                    : scopeType === 'service_account'
                                      ? 'Service account'
                                      : 'Member'}{' '}
                                not found.
                            </p>
                        )}
                    </div>
                )}
            </SidePanelContentContainer>
        </div>
    )
}

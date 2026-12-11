import { useActions, useValues } from 'kea'

import { IconPlus, IconSparkles } from '@posthog/icons'

import { AccessControlAction } from 'lib/components/AccessControlAction'
import { LemonButton } from 'lib/lemon-ui/LemonButton'
import {
    reportDashboardEmptyAddChartClicked,
    reportDashboardEmptyStartWithAiClicked,
} from 'scenes/dashboard/dashboardEvents'
import { DASHBOARD_CANNOT_EDIT_MESSAGE } from 'scenes/dashboard/DashboardHeader'
import { dashboardLogic } from 'scenes/dashboard/dashboardLogic'
import { maxGlobalLogic } from 'scenes/max/maxGlobalLogic'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'
import { sidePanelStateLogic } from '~/layout/navigation-3000/sidepanel/sidePanelStateLogic'
import { AccessControlLevel, AccessControlResourceType, DashboardType, SidePanelTab } from '~/types'

import { addInsightToDashboardLogic } from './addInsightToDashboardModalLogic'
import { DashboardLoadingState } from './components/DashboardLoadingState/DashboardLoadingState'

function DashboardEmptyActions({
    canEdit,
    dashboard,
    aiDisabledReason,
    aiChatBackendAvailable,
    onAddInsight,
    onStartWithAi,
}: {
    canEdit: boolean
    dashboard: DashboardType | null | undefined
    aiDisabledReason: string | false
    aiChatBackendAvailable: boolean
    onAddInsight: () => void
    onStartWithAi: () => void
}): JSX.Element | null {
    if (!dashboard) {
        return null
    }

    return (
        <div className="flex flex-wrap items-center justify-center gap-2">
            <AccessControlAction
                resourceType={AccessControlResourceType.Dashboard}
                minAccessLevel={AccessControlLevel.Editor}
                userAccessLevel={dashboard.user_access_level}
            >
                <LemonButton
                    data-attr="dashboard-add-graph-header"
                    type="primary"
                    icon={<IconPlus />}
                    onClick={() => {
                        reportDashboardEmptyAddChartClicked(dashboard.id)
                        onAddInsight()
                    }}
                    disabledReason={canEdit ? null : DASHBOARD_CANNOT_EDIT_MESSAGE}
                >
                    Add a chart
                </LemonButton>
            </AccessControlAction>
            {!aiChatBackendAvailable && (
                <LemonButton type="secondary" disabledReason={AI_CHAT_UNAVAILABLE_REASON}>
                    Build with Hoggium AI (unavailable)
                </LemonButton>
            )}
            {!aiDisabledReason && (
                <AccessControlAction
                    resourceType={AccessControlResourceType.Dashboard}
                    minAccessLevel={AccessControlLevel.Editor}
                    userAccessLevel={dashboard.user_access_level}
                >
                    <LemonButton
                        data-attr="dashboard-start-with-ai"
                        type="secondary"
                        icon={<IconSparkles />}
                        onClick={() => {
                            reportDashboardEmptyStartWithAiClicked(dashboard.id)
                            onStartWithAi()
                        }}
                        disabledReason={canEdit ? null : DASHBOARD_CANNOT_EDIT_MESSAGE}
                    >
                        Start with a prompt
                    </LemonButton>
                </AccessControlAction>
            )}
        </div>
    )
}

function EmptyDashboardContent({ canEdit }: { canEdit: boolean }): JSX.Element {
    const { showAddInsightToDashboardModal } = useActions(addInsightToDashboardLogic)
    const { dashboard } = useValues(dashboardLogic)
    const { openSidePanel } = useActions(sidePanelStateLogic)
    const { dataProcessingAccepted, dataProcessingApprovalDisabledReason } = useValues(maxGlobalLogic)
    const { aiChatBackendAvailable } = useValues(aiShellLogic)
    const aiDisabledReason = !aiChatBackendAvailable
        ? AI_CHAT_UNAVAILABLE_REASON
        : !dataProcessingAccepted &&
          (dataProcessingApprovalDisabledReason ?? 'Approve AI data processing to use Hoggium AI')

    return (
        <div className="flex flex-col items-center gap-4 py-16 text-center" data-attr="dashboard-empty-state">
            <div className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold mb-0">Every great dashboard starts with one tile</h2>
                {!canEdit && <p className="text-secondary mb-0">Tiles show up here once someone adds them.</p>}
            </div>
            <DashboardEmptyActions
                canEdit={canEdit}
                dashboard={dashboard}
                aiDisabledReason={aiDisabledReason}
                aiChatBackendAvailable={aiChatBackendAvailable}
                onAddInsight={showAddInsightToDashboardModal}
                onStartWithAi={() => openSidePanel(SidePanelTab.Max)}
            />
        </div>
    )
}

export function EmptyDashboardComponent({ loading, canEdit }: { loading: boolean; canEdit: boolean }): JSX.Element {
    if (loading) {
        return <DashboardLoadingState />
    }

    return <EmptyDashboardContent canEdit={canEdit} />
}

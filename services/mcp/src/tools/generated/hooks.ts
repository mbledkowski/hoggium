// AUTO-GENERATED — do not edit

import hooks0 from '@/tools/dataWarehouse/viewGetHooks'
import hooks1 from '@/tools/engineeringAnalytics/redactFailureLogsHooks'
import hooks2 from '@/tools/errorTracking/platformAlertHooks'
import hooks3 from '@/tools/errorTracking/platformAlertReadHooks'
import hooks4 from '@/tools/featureFlags/conditionIdHooks'
import hooks5 from '@/tools/featureFlags/createFeatureFlagHooks'
import hooks6 from '@/tools/featureFlags/updateFeatureFlagHooks'
import hooks7 from '@/tools/logs/groupByRedactionHooks'
import hooks8 from '@/tools/logs/queryLogsHooks'
import hooks9 from '@/tools/logs/redactCredentialsHooks'
import hooks10 from '@/tools/replay/sessionRecordingGetHooks'
import hooks11 from '@/tools/signals/errorTrackingIssueReportsHooks'
import hooks12 from '@/tools/signals/inboxMySettingsHooks'
import type { ToolHooks } from '@/tools/tool-hooks'
import hooks13 from '@/tools/workflows/broadcastLinkHooks'
import hooks14 from '@/tools/workflows/dataSuggestionCreateHooks'
import hooks15 from '@/tools/workflows/testSenderNoteHooks'

export const GENERATED_TOOL_HOOKS: Record<string, ToolHooks<any>> = {
    'dataWarehouse/viewGetHooks': hooks0,
    'engineeringAnalytics/redactFailureLogsHooks': hooks1,
    'errorTracking/platformAlertHooks': hooks2,
    'errorTracking/platformAlertReadHooks': hooks3,
    'featureFlags/conditionIdHooks': hooks4,
    'featureFlags/createFeatureFlagHooks': hooks5,
    'featureFlags/updateFeatureFlagHooks': hooks6,
    'logs/groupByRedactionHooks': hooks7,
    'logs/queryLogsHooks': hooks8,
    'logs/redactCredentialsHooks': hooks9,
    'replay/sessionRecordingGetHooks': hooks10,
    'signals/errorTrackingIssueReportsHooks': hooks11,
    'signals/inboxMySettingsHooks': hooks12,
    'workflows/broadcastLinkHooks': hooks13,
    'workflows/dataSuggestionCreateHooks': hooks14,
    'workflows/testSenderNoteHooks': hooks15,
}

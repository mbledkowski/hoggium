// AUTO-GENERATED — do not edit

import hooks0 from '@/tools/dataWarehouse/viewGetHooks'
import hooks1 from '@/tools/engineeringAnalytics/redactFailureLogsHooks'
import hooks2 from '@/tools/featureFlags/conditionIdHooks'
import hooks3 from '@/tools/featureFlags/createFeatureFlagHooks'
import hooks4 from '@/tools/featureFlags/updateFeatureFlagHooks'
import hooks5 from '@/tools/logs/groupByRedactionHooks'
import hooks6 from '@/tools/logs/queryLogsHooks'
import hooks7 from '@/tools/logs/redactCredentialsHooks'
import hooks8 from '@/tools/replay/sessionRecordingGetHooks'
import hooks9 from '@/tools/signals/inboxMySettingsHooks'
import type { ToolHooks } from '@/tools/tool-hooks'
import hooks10 from '@/tools/workflows/broadcastLinkHooks'
import hooks11 from '@/tools/workflows/dataSuggestionCreateHooks'
import hooks12 from '@/tools/workflows/testSenderNoteHooks'

export const GENERATED_TOOL_HOOKS: Record<string, ToolHooks<any>> = {
    'dataWarehouse/viewGetHooks': hooks0,
    'engineeringAnalytics/redactFailureLogsHooks': hooks1,
    'featureFlags/conditionIdHooks': hooks2,
    'featureFlags/createFeatureFlagHooks': hooks3,
    'featureFlags/updateFeatureFlagHooks': hooks4,
    'logs/groupByRedactionHooks': hooks5,
    'logs/queryLogsHooks': hooks6,
    'logs/redactCredentialsHooks': hooks7,
    'replay/sessionRecordingGetHooks': hooks8,
    'signals/inboxMySettingsHooks': hooks9,
    'workflows/broadcastLinkHooks': hooks10,
    'workflows/dataSuggestionCreateHooks': hooks11,
    'workflows/testSenderNoteHooks': hooks12,
}

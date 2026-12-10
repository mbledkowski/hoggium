import { emptyResultRule } from '../empty-result-rule'
import type { GuidanceRule } from '../rule-schema'

const QUERY_LOGS_TOOL = 'query-logs'

function logsRule(rule: { id: string; hasLogs: boolean; text: string }): GuidanceRule {
    return emptyResultRule({
        id: rule.id,
        tool: QUERY_LOGS_TOOL,
        needsEventData: false,
        when: async ({ productState }) => (await productState.hasLogs()) === rule.hasLogs,
        text: rule.text,
    })
}

const rules: GuidanceRule[] = [
    logsRule({
        id: 'logs-empty-to-no-logs',
        hasLogs: false,
        text: [
            'Hoggium holds no logs for this project, in any service or date range.',
            'This result does not show whether a service tries to send logs.',
            'Hoggium receives logs over OTLP.',
        ].join(' '),
    }),
    logsRule({
        id: 'logs-empty-to-no-match',
        hasLogs: true,
        text: 'This project has logs, but none matched this query in this date range.',
    }),
]

export default rules

import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { GENERATED_TOOLS as FEATURE_FLAG_TOOLS } from '@/tools/generated/feature_flags'

// Every alias must normalize to `id` on every flag tool that takes a flag
// id, or the `flagId` / `flag_id` validation failures come back.
/** Tool names whose advertised input schema has a top-level `id` property. */
function toolsWithIdParam(tools: Record<string, () => { schema: z.ZodTypeAny }>): string[] {
    return Object.entries(tools)
        .filter(([, factory]) => {
            const json = z.toJSONSchema(factory().schema, { io: 'input', reused: 'inline' }) as {
                properties?: Record<string, unknown>
            }
            return Boolean(json.properties?.id)
        })
        .map(([name]) => name)
        .sort()
}


// The flag tools only gained aliases on the by-key lookup; the id-based tools kept failing on
// `flagId` / `flag_id` at the same rate, so they take the numeric-id aliases too.
describe('feature flag id aliases', () => {
    const FLAG_ID_TOOLS = [
        'delete-feature-flag',
        'feature-flag-archive',
        'feature-flag-disable',
        'feature-flag-enable',
        'feature-flag-get-definition',
        'feature-flag-get-version',
        'feature-flag-restore',
        'feature-flag-restore-version',
        'feature-flag-roll-out-to-everyone',
        'feature-flag-rules-update',
        'feature-flag-set-release-condition-rollout',
        'feature-flag-unarchive',
        'feature-flags-activity-retrieve',
        'feature-flags-dependent-flags-retrieve',
        'feature-flags-status-retrieve',
        'feature-flags-test-evaluation-create',
        'update-feature-flag',
    ] as const

    const ALIAS_KEYS = ['flagId', 'flag_id', 'feature_flag_id', 'featureFlagId'] as const

    const REQUIRED_EXTRAS: Record<string, Record<string, unknown>> = {
        'feature-flags-test-evaluation-create': { distinct_id: 'user-1' },
        'feature-flag-get-version': { version_number: 2 },
        'feature-flag-restore-version': { version_number: 2, version: 3 },
        'feature-flag-roll-out-to-everyone': { version: 3 },
        'feature-flag-rules-update': {
            version: 3,
            filters: { version: 2, return_type: 'boolean', default_value: false, rules: [] },
        },
        'feature-flag-set-release-condition-rollout': { condition_index: 0, rollout_percentage: 25, version: 3 },
    }

    // `id` on these is a scheduled change id, not a flag id.
    const NON_FLAG_ID_TOOLS = new Set(['scheduled-changes-delete', 'scheduled-changes-get', 'scheduled-changes-update'])

    it('covers every generated flag tool that takes a flag id', () => {
        const idTools = toolsWithIdParam(FEATURE_FLAG_TOOLS).filter((name) => !NON_FLAG_ID_TOOLS.has(name))
        expect(idTools).toEqual([...FLAG_ID_TOOLS].sort())
    })

    describe.each(FLAG_ID_TOOLS.map((name) => [name]))('%s normalizes aliases to `id`', (toolName) => {
        const factory = FEATURE_FLAG_TOOLS[toolName]
        const extras = REQUIRED_EXTRAS[toolName] ?? {}

        it.each([
            ['id (numeric)', { id: 7 }, 7],
            ['flagId', { flagId: 7 }, 7],
            ['flag_id', { flag_id: '7' }, 7],
            ['feature_flag_id', { feature_flag_id: 7 }, 7],
            ['featureFlagId', { featureFlagId: 7 }, 7],
            ['id over aliases on conflict', { id: 1, flagId: 2 }, 1],
        ])('accepts %s', (_label, input, expected) => {
            const result = factory!().schema.safeParse({ ...extras, ...input })
            expect(result.success, JSON.stringify(result.error?.issues)).toBe(true)
            const data = result.data as Record<string, unknown>
            expect(data.id).toEqual(expected)
            for (const alias of ALIAS_KEYS) {
                expect(data).not.toHaveProperty(alias)
            }
        })

        it('still rejects a call with no identifier', () => {
            expect(factory!().schema.safeParse({ ...extras }).success).toBe(false)
        })
    })
})

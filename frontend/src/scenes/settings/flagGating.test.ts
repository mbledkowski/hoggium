import { MOCK_DEFAULT_ORGANIZATION, MOCK_DEFAULT_TEAM } from 'lib/api.mock'

import { FEATURE_FLAGS } from 'lib/constants'
import { urls } from 'scenes/urls'

import { matchesFlagDefinition, visibleSettingsSections } from './flagGating'
import { SETTINGS_MAP } from './SettingsMap'

const flagKeys = Object.keys(FEATURE_FLAGS) as (keyof typeof FEATURE_FLAGS)[]
const FLAG_A = flagKeys[0]
const FLAG_B = flagKeys[1]

describe('flagGating', () => {
    describe('matchesFlagDefinition', () => {
        it.each([
            ['no flag condition', undefined, {}, true],
            ['plain flag enabled', FLAG_A, { [FEATURE_FLAGS[FLAG_A]]: true }, true],
            ['plain flag disabled', FLAG_A, {}, false],
            ['plain flag variant value', FLAG_A, { [FEATURE_FLAGS[FLAG_A]]: 'test' }, true],
            ['negated flag absent', `!${FLAG_A}`, {}, true],
            ['negated flag enabled', `!${FLAG_A}`, { [FEATURE_FLAGS[FLAG_A]]: true }, false],
            ['tuple flag matching value', [[FLAG_A, 'control']], { [FEATURE_FLAGS[FLAG_A]]: 'control' }, true],
            ['tuple flag wrong value', [[FLAG_A, 'control']], { [FEATURE_FLAGS[FLAG_A]]: 'test' }, false],
            ['tuple flag missing', [[FLAG_A, 'control']], {}, false],
            ['all of multiple conditions met', [FLAG_A, `!${FLAG_B}`], { [FEATURE_FLAGS[FLAG_A]]: true }, true],
            ['one of multiple conditions failing', [FLAG_A, FLAG_B], { [FEATURE_FLAGS[FLAG_A]]: true }, false],
        ])('%s', (_name, flagKey, featureFlags, expected) => {
            expect(matchesFlagDefinition(flagKey as any, featureFlags as any)).toBe(expected)
        })
    })

    // The sidebar lists these sections disabled on an installation without the proprietary
    // components, so the navigation must not drop them.
    it('keeps sections that need proprietary components in the navigation', () => {
        const sections = visibleSettingsSections(SETTINGS_MAP, {
            featureFlags: { [FEATURE_FLAGS.STARTUP_PROGRAM_INTENT]: true },
            realm: null,
            currentOrganization: MOCK_DEFAULT_ORGANIZATION,
            currentTeam: MOCK_DEFAULT_TEAM,
            hasOrganizationIntegrations: false,
            billingEntryUrl: urls.organizationBilling(),
            isAdminOrOwner: true,
            isStaff: false,
        })

        expect(sections.map((section) => section.id)).toEqual(
            expect.arrayContaining(['organization-billing', 'organization-ssf', 'organization-startup-program'])
        )
    })
})

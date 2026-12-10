import '@testing-library/jest-dom'

import { cleanup, render, screen } from '@testing-library/react'

import { PROPRIETARY_FEATURE_UNAVAILABLE_REASON, preflightLogic } from 'lib/logic/preflightLogic'

import { initKeaTests } from '~/test/init'
import { AccessControlLevel, PreflightStatus } from '~/types'

import { AccessControlFilters } from './AccessControlFilters'

jest.mock('@posthog/lemon-ui', () => {
    const actual = jest.requireActual('@posthog/lemon-ui')
    return {
        ...actual,
        LemonButton: ({ children, disabledReason }: any) => (
            <button disabled={!!disabledReason}>
                {children}
                {disabledReason ? <span>{disabledReason}</span> : null}
            </button>
        ),
    }
})

describe('AccessControlFilters', () => {
    beforeEach(() => {
        initKeaTests()
    })

    afterEach(() => {
        cleanup()
    })

    it('shows the unavailable reason for the roles filter when proprietary features are unavailable', () => {
        preflightLogic.actions.loadPreflightSuccess({
            proprietary_features_available: false,
        } as PreflightStatus)

        render(
            <AccessControlFilters
                activeTab="roles"
                searchText=""
                setSearchText={jest.fn()}
                filters={{ roleIds: [], memberIds: [], resourceKeys: [], ruleLevels: [] }}
                setFilters={jest.fn()}
                roles={[]}
                members={[]}
                resources={[]}
                ruleOptions={[{ key: AccessControlLevel.None, label: 'None' }]}
                canUseRoles={false}
            />
        )

        expect(screen.getByText(PROPRIETARY_FEATURE_UNAVAILABLE_REASON)).toBeInTheDocument()
    })
})

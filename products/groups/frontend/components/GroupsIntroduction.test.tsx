import '@testing-library/jest-dom'

import { cleanup, render, screen } from '@testing-library/react'
import { Provider } from 'kea'

import { PROPRIETARY_FEATURE_UNAVAILABLE_REASON, preflightLogic } from 'lib/logic/preflightLogic'

import { initKeaTests } from '~/test/init'
import { PreflightStatus } from '~/types'

import { GroupIntroductionFooter, GroupsIntroduction } from './GroupsIntroduction'

describe('GroupsIntroduction', () => {
    afterEach(cleanup)

    it('keeps the introduction and shows the reason without an upgrade action when proprietary features are unavailable', () => {
        initKeaTests()
        preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: false } as PreflightStatus)

        render(
            <Provider>
                <GroupsIntroduction />
                <GroupIntroductionFooter needsUpgrade />
            </Provider>
        )

        expect(screen.getByText('Start tracking groups')).toBeInTheDocument()
        const footer = screen.getByText(/^Track usage of groups of users with Group Analytics\./)
        expect(footer).toHaveTextContent(
            `Track usage of groups of users with Group Analytics. ${PROPRIETARY_FEATURE_UNAVAILABLE_REASON}. Learn more`
        )
        expect(screen.getAllByText(PROPRIETARY_FEATURE_UNAVAILABLE_REASON)).toHaveLength(2)
        expect(document.body.textContent).not.toMatch(/Upgrade|addon/)

        const links = screen.getAllByRole('link')
        expect(links).toHaveLength(2)
        for (const link of links) {
            expect(link).toHaveAttribute(
                'href',
                expect.stringContaining('https://posthog.com/docs/user-guides/group-analytics')
            )
        }
    })
})

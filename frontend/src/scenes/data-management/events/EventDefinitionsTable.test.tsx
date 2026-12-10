import '@testing-library/jest-dom'

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'kea'
import { router } from 'kea-router'
import { expectLogic } from 'kea-test-utils'

import { preflightLogic } from 'lib/logic/preflightLogic'
import { eventDefinitionsTableLogic } from 'scenes/data-management/events/eventDefinitionsTableLogic'
import { urls } from 'scenes/urls'

import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import { mockEventDefinitions } from '~/test/mocks'
import { PreflightStatus } from '~/types'

import { EventDefinitionsTable } from './EventDefinitionsTable'

describe('EventDefinitionsTable', () => {
    beforeEach(() => {
        useMocks({
            get: {
                '/_preflight/': () => [200, { proprietary_features_available: true }],
                '/api/projects/:team/event_definitions': () => [
                    200,
                    { results: mockEventDefinitions.slice(0, 3), count: 3, previous: null, next: null },
                ],
            },
        })
        initKeaTests()
        router.actions.push(urls.eventDefinitions())
    })

    afterEach(() => {
        cleanup()
    })

    it('greys out Verify, Unverify, Hide and Unhide with the reason when proprietary features are unavailable', async () => {
        const updateVerified = jest.fn(() => [200, { updated: [], skipped: [] }])
        const updateHidden = jest.fn(() => [200, { updated: [], skipped: [] }])
        useMocks({
            post: {
                '/api/projects/:team/event_definitions/bulk_update_verified/': updateVerified,
                '/api/projects/:team/event_definitions/bulk_update_hidden/': updateHidden,
            },
        })

        preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: false } as PreflightStatus)
        const logic = eventDefinitionsTableLogic({ key: 'scene' })
        logic.mount()
        await expectLogic(logic).toFinishAllListeners()
        await expectLogic(preflightLogic).toFinishAllListeners()
        preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: false } as PreflightStatus)

        render(
            <Provider>
                <EventDefinitionsTable />
            </Provider>
        )

        await userEvent.click(screen.getByLabelText(`Select event ${mockEventDefinitions[0].name}`))
        await userEvent.click(screen.getByText('Bulk edit'))

        expect(screen.getByText('Update tags').closest('button')).not.toHaveAttribute('aria-disabled', 'true')
        for (const label of ['Verify', 'Unverify', 'Hide', 'Unhide']) {
            expect(screen.getByText(label).closest('button')).toHaveAttribute('aria-disabled', 'true')
        }

        await userEvent.click(screen.getByText('Verify'))
        await userEvent.click(screen.getByText('Hide'))
        expect(updateVerified).not.toHaveBeenCalled()
        expect(updateHidden).not.toHaveBeenCalled()
    })

    it('keeps Verify and Hide off the bulk menu when proprietary features are available and the backend does not report them', async () => {
        await expectLogic(preflightLogic).toFinishAllListeners()
        const logic = eventDefinitionsTableLogic({ key: 'scene' })
        logic.mount()
        await expectLogic(logic).toFinishAllListeners()

        render(
            <Provider>
                <EventDefinitionsTable />
            </Provider>
        )

        await userEvent.click(screen.getByLabelText(`Select event ${mockEventDefinitions[0].name}`))
        await userEvent.click(screen.getByText('Bulk edit'))

        expect(screen.getByText('Update tags')).toBeInTheDocument()
        expect(screen.queryByText('Verify')).not.toBeInTheDocument()
        expect(screen.queryByText('Hide')).not.toBeInTheDocument()
    })
})

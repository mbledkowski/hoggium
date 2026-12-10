/* oxlint-disable react-hooks/rules-of-hooks -- useMocks is a test helper, not a React hook */
import '@testing-library/jest-dom'

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BindLogic, Provider } from 'kea'

import { preflightLogic } from 'lib/logic/preflightLogic'

import preflightJson from '~/mocks/fixtures/_preflight.json'
import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import type { PreflightStatus } from '~/types'

import { ReplayBulkBar } from './ReplayBulkBar'
import { sessionRecordingsPlaylistLogic } from './sessionRecordingsPlaylistLogic'

const scannerItems = (): NodeListOf<HTMLElement> =>
    document.querySelectorAll<HTMLElement>('[data-attr="vision-bulk-scan-scanner-item"]')

describe('ReplayBulkBar vision scan gate', () => {
    const logicProps = {
        logicKey: 'replay-bulk-bar-test',
        updateSearchParams: false,
    }
    const recordings = [
        {
            id: 'recording-1',
            viewed: false,
            recording_duration: 10,
            start_time: '2026-01-01T00:00:00Z',
            end_time: '2026-01-01T00:00:10Z',
            snapshot_source: 'web' as const,
        },
        {
            id: 'recording-2',
            viewed: false,
            recording_duration: 10,
            start_time: '2026-01-01T00:01:00Z',
            end_time: '2026-01-01T00:01:10Z',
            snapshot_source: 'web' as const,
        },
    ]
    const listScanners = jest.fn(() => ({
        count: 1,
        next: null,
        previous: null,
        results: [{ id: 'scanner-1', name: 'Errors', enabled: true }],
    }))
    const getQuota = jest.fn(() => ({ credits_used: 0 }))
    const startScan = jest.fn(() => ({}))

    beforeEach(() => {
        useMocks({
            get: {
                '/api/environments/:team_id/session_recordings': {
                    results: recordings,
                    has_next: false,
                },
                '/api/environments/:team_id/session_recordings/properties': {
                    results: [],
                },
                '/api/projects/:team_id/vision/scanners/': listScanners,
                '/api/projects/:team_id/vision/quota/': getQuota,
            },
            post: {
                '/api/projects/:team_id/vision/scanners/:id/observe/': startScan,
            },
        })
    })

    afterEach(() => {
        cleanup()
        sessionRecordingsPlaylistLogic(logicProps).unmount()
        jest.clearAllMocks()
    })

    async function openBulkMenuWithTwoSelected(available: boolean): Promise<void> {
        const preflight = {
            ...preflightJson,
            is_debug: true,
            cloud: false,
            proprietary_features_available: available,
        } as unknown as PreflightStatus
        useMocks({ get: { '/_preflight': preflight } })
        initKeaTests()
        preflightLogic.actions.loadPreflightSuccess(preflight)
        const logic = sessionRecordingsPlaylistLogic(logicProps)
        logic.mount()
        await waitFor(() => {
            expect(logic.values.otherRecordings.map((recording) => recording.id).sort()).toEqual([
                'recording-1',
                'recording-2',
            ])
        })
        logic.actions.setSelectedRecordingsIds(['recording-1', 'recording-2'])

        render(
            <Provider>
                <BindLogic logic={sessionRecordingsPlaylistLogic} props={logicProps}>
                    <ReplayBulkBar type="filters" />
                </BindLogic>
            </Provider>
        )
        await userEvent.setup().click(screen.getByLabelText('More actions'))
        await waitFor(() => {
            expect(document.querySelector('[data-attr="vision-bulk-scan-recordings"]')).not.toBeNull()
        })
    }

    it('shows the scan entry disabled without the proprietary gateway and never calls the vision API', async () => {
        await openBulkMenuWithTwoSelected(false)

        expect(screen.getByText('2 selected')).toBeInTheDocument()
        const [trigger] = document.querySelectorAll<HTMLElement>('[data-attr="vision-bulk-scan-recordings"]')
        expect(trigger).toHaveAttribute('aria-disabled', 'true')
        expect(trigger).toHaveTextContent('Scan these recordings')

        fireEvent.click(trigger)

        expect(scannerItems()).toHaveLength(0)
        expect(listScanners).not.toHaveBeenCalled()
        expect(getQuota).not.toHaveBeenCalled()
        expect(startScan).not.toHaveBeenCalled()
    })

    it('keeps the scan entry usable with the proprietary gateway', async () => {
        const user = userEvent.setup()
        await openBulkMenuWithTwoSelected(true)

        expect(screen.getByText('2 selected')).toBeInTheDocument()
        const [trigger] = document.querySelectorAll<HTMLElement>('[data-attr="vision-bulk-scan-recordings"]')
        expect(trigger).not.toHaveAttribute('aria-disabled', 'true')
        expect(trigger).toHaveTextContent('Scan these recordings')
        await waitFor(() => expect(listScanners).toHaveBeenCalled())

        await user.hover(trigger)
        await waitFor(() => expect(trigger).toHaveAttribute('aria-expanded', 'true'))
        await waitFor(() => expect(scannerItems()).toHaveLength(1))
        fireEvent.click(scannerItems()[0])
        await waitFor(() => expect(startScan).toHaveBeenCalledTimes(2))
    })
})

import '@testing-library/jest-dom'

import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { preflightLogic } from 'lib/logic/preflightLogic'

import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import type { PreflightStatus } from '~/types'

import type { ScannerHandoffFromFilters } from '../scannerHandoffFromFilters'
import { ReplayFiltersScannerEntryPoint } from './ReplayFiltersScannerEntryPoint'

const handoff: ScannerHandoffFromFilters = {
    searchParams: {},
    query: { kind: 'RecordingsQuery' } as unknown as ScannerHandoffFromFilters['query'],
    chosenQuery: { kind: 'RecordingsQuery' } as unknown as ScannerHandoffFromFilters['chosenQuery'],
    experiment: null,
    pinnedSessionCount: 0,
    droppedCommentSearch: false,
    narrowsSessions: false,
}

describe('ReplayFiltersScannerEntryPoint', () => {
    let visionRequests: string[]

    beforeEach(() => {
        initKeaTests()
        visionRequests = []
        useMocks({
            get: {
                '/api/projects/:team/vision/quota/': () => {
                    visionRequests.push('quota')
                    return [200, {}]
                },
                '/api/projects/:team/vision/scanners/': () => {
                    visionRequests.push('scanners')
                    return [200, { results: [] }]
                },
            },
        })
    })

    afterEach(() => {
        cleanup()
    })

    it('disables the entry point on a dev/cloud preflight without proprietary features', async () => {
        preflightLogic.actions.loadPreflightSuccess({
            cloud: true,
            is_test: false,
            proprietary_features_available: false,
        } as PreflightStatus)

        render(<ReplayFiltersScannerEntryPoint handoff={handoff} />)

        const button = screen.getByRole('button', { name: /Have AI watch new recordings/i })
        expect(button).toHaveAttribute('aria-disabled', 'true')
        expect(visionRequests).toEqual([])

        fireEvent.click(button)

        expect(button).toHaveAttribute('aria-disabled', 'true')
        expect(document.querySelector('[data-attr="replay-filters-scanner-goal"]')).toBeNull()
        expect(visionRequests).toEqual([])
    })

    it('shows an enabled entry point on a dev/cloud preflight with proprietary features', () => {
        preflightLogic.actions.loadPreflightSuccess({
            cloud: true,
            is_test: false,
            proprietary_features_available: true,
        } as PreflightStatus)

        render(<ReplayFiltersScannerEntryPoint handoff={handoff} />)

        const button = screen.getByRole('button', { name: /Have AI watch new recordings/i })
        expect(button).not.toHaveAttribute('aria-disabled', 'true')
    })
})

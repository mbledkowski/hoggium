import '@testing-library/jest-dom'

import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import { initKeaTests } from '~/test/init'

import { ReplayListColumn } from './ReplayListColumn'
import { ReplayListColumnWithPicks } from './ReplayListColumnWithPicks'

describe('ReplayListColumn', () => {
    beforeEach(() => {
        initKeaTests()
    })

    afterEach(() => {
        cleanup()
    })

    const recordingsList = <div>recordings list</div>
    const picksList = <div>picks list</div>

    it('keeps the recordings usable and offers a disabled Highlights tab while the vision API is unavailable', () => {
        const onPicksSelected = jest.fn()
        render(
            <ReplayListColumn
                logicKey="gate"
                recordingsList={recordingsList}
                picksMode={null}
                picksDisabledReason="Vision needs the managed service"
                onPicksSelected={onPicksSelected}
            />
        )

        expect(screen.getByText('recordings list')).toBeInTheDocument()
        const highlightsTab = screen.getByText('Highlights').closest('button')!
        expect(highlightsTab).toHaveAttribute('aria-disabled', 'true')
        expect(highlightsTab).toHaveAttribute('title', 'Vision needs the managed service')

        fireEvent.click(highlightsTab)

        expect(screen.getByText('recordings list')).toBeInTheDocument()
        expect(highlightsTab).toHaveAttribute('aria-selected', 'false')
        expect(onPicksSelected).not.toHaveBeenCalled()
    })

    it('enables Highlights once the vision API becomes available', () => {
        const { rerender } = render(
            <ReplayListColumn
                logicKey="gate"
                recordingsList={recordingsList}
                picksMode={null}
                picksDisabledReason="Vision needs the managed service"
            />
        )

        rerender(
            <ReplayListColumn logicKey="gate" recordingsList={recordingsList} picksList={picksList} picksMode="picks" />
        )

        expect(screen.getByText('Highlights').closest('button')).not.toHaveAttribute('aria-disabled', 'true')
        expect(screen.getByText('picks list')).toBeInTheDocument()
    })

    it('shows no Highlights tab when picks are not offered', () => {
        render(<ReplayListColumn logicKey="gate" recordingsList={recordingsList} picksMode={null} collections />)

        expect(screen.queryByText('Highlights')).not.toBeInTheDocument()
        expect(screen.getByText('Collections')).toBeInTheDocument()
    })

    it('keeps Collections usable next to the disabled Highlights tab', () => {
        render(
            <ReplayListColumnWithPicks
                logicKey="gate"
                recordingsList={recordingsList}
                collections
                picksDisabledReason="Vision needs the managed service"
            />
        )

        expect(screen.getByText('Collections').closest('button')).not.toHaveAttribute('aria-disabled', 'true')
        expect(screen.getByText('recordings list')).toBeInTheDocument()
    })
})

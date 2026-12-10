import '@testing-library/jest-dom'

import { cleanup, render, screen } from '@testing-library/react'

import { preflightLogic } from 'lib/logic/preflightLogic'

import { initKeaTests } from '~/test/init'
import { PreflightStatus } from '~/types'

import type { DataHealthIssue } from './pipelineHealthLogic'
import { PipelineStatusIssueCard } from './PipelineStatusIssueCard'

const issue: DataHealthIssue = {
    id: 'mv-1',
    name: 'my_view',
    type: 'materialized_view',
    status: 'failed',
    error: 'Query failed',
    failed_at: null,
    url: null,
}

describe('PipelineStatusIssueCard', () => {
    afterEach(cleanup)

    it('shows a disabled contact-support control when proprietary features are unavailable', () => {
        initKeaTests()
        preflightLogic.mount()
        preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: false } as PreflightStatus)

        render(<PipelineStatusIssueCard issue={issue} />)

        const support = screen.getByText('contact your instance administrator')
        const control = support.closest('a,button')
        expect(control).toBeDisabled()
        expect(control).not.toHaveAttribute('href')
    })
})

import '@testing-library/jest-dom'

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BindLogic, Provider } from 'kea'
import { expectLogic } from 'kea-test-utils'

import api from 'lib/api'
import { PROPRIETARY_FEATURE_UNAVAILABLE_REASON, preflightLogic } from 'lib/logic/preflightLogic'

import { SurveyHeadline } from './SurveyHeadline'
import { surveyLogic } from './surveyLogic'

import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import { PreflightStatus } from '~/types'

describe('SurveyHeadline', () => {
    beforeEach(() => {
        initKeaTests()
        useMocks({
            get: {
                '/api/projects/:team/surveys/': () => [200, { count: 0, results: [], next: null, previous: null }],
                '/api/projects/:team/surveys/test-survey/': () => [
                    200,
                    { id: 'test-survey', name: 'Saved survey', start_date: '2026-03-01T10:00:00Z', questions: [] },
                ],
                '/api/projects/:team/surveys/test-survey/archived-response-uuids/': () => [200, []],
            },
        })
        jest.spyOn(api, 'queryHogQL').mockResolvedValue({ results: [] })
    })

    afterEach(() => {
        cleanup()
    })

    async function renderHeadline(available: boolean): Promise<void> {
        preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: available } as PreflightStatus)
        const logic = surveyLogic({ id: 'test-survey' })
        logic.mount()
        await expectLogic(logic).toFinishAllListeners()
        await expectLogic(preflightLogic).toFinishAllListeners()
        preflightLogic.actions.loadPreflightSuccess({ proprietary_features_available: available } as PreflightStatus)

        render(
            <Provider>
                <BindLogic logic={surveyLogic} props={{ id: 'test-survey' }}>
                    <SurveyHeadline />
                </BindLogic>
            </Provider>
        )
    }
    it('renders nothing without a summary when proprietary features are available', async () => {
        await renderHeadline(true)

        expect(screen.queryByText('What your responses are saying')).not.toBeInTheDocument()
    })

    it('shows why the summary cannot be generated and sends no request when proprietary features are unavailable', async () => {
        await renderHeadline(false)
        const getSummaryHeadline = jest.spyOn(api.surveys, 'getSummaryHeadline').mockResolvedValue({
            headline: 'Responses are positive',
            responses_sampled: 3,
            has_more: false,
        })
        expect(await screen.findByText(PROPRIETARY_FEATURE_UNAVAILABLE_REASON)).toBeInTheDocument()
        const regenerate = await screen.findByRole('button', { name: 'Generate summary' })
        expect(regenerate).toHaveAttribute('aria-disabled', 'true')

        await userEvent.click(regenerate)
        expect(getSummaryHeadline).not.toHaveBeenCalled()
    })
})

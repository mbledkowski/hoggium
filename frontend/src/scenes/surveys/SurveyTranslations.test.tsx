import '@testing-library/jest-dom'

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BindLogic } from 'kea'
import { expectLogic } from 'kea-test-utils'

import { PROPRIETARY_FEATURE_UNAVAILABLE_REASON, preflightLogic } from 'lib/logic/preflightLogic'

import { useMocks } from '~/mocks/jest'
import { initKeaTests } from '~/test/init'
import type { PreflightStatus, Survey } from '~/types'

import { surveyLogic } from './surveyLogic'
import { SurveyTranslations } from './SurveyTranslations'

describe('SurveyTranslations', () => {
    beforeEach(() => {
        initKeaTests()
    })

    afterEach(() => {
        cleanup()
    })

    it('disables Translate with AI when proprietary features are unavailable', async () => {
        useMocks({
            get: {
                '/api/projects/:team/surveys/test-survey/': () => [200, { id: 'test-survey' } as Partial<Survey>],
                '/api/projects/:team/surveys/responses_count': () => [200, {}],
            },
        })
        preflightLogic.mount()
        await expectLogic(preflightLogic).toFinishAllListeners()
        preflightLogic.actions.loadPreflightSuccess({
            proprietary_features_available: false,
        } as unknown as PreflightStatus)

        const logic = surveyLogic({ id: 'test-survey' })
        logic.mount()
        logic.actions.loadSurveySuccess({ id: 'test-survey', name: 'Test survey', questions: [] } as unknown as Survey)

        render(
            <BindLogic logic={surveyLogic} props={{ id: 'test-survey' }}>
                <SurveyTranslations />
            </BindLogic>
        )

        const button = screen.getByRole('button', { name: 'Translate with AI' })
        expect(button).toHaveAttribute('aria-disabled', 'true')
        await userEvent.hover(button)
        expect(await screen.findByText(PROPRIETARY_FEATURE_UNAVAILABLE_REASON)).toBeInTheDocument()
    })

    it('uses the existing disabled reason when proprietary features are available', async () => {
        useMocks({
            get: {
                '/api/projects/:team/surveys/test-survey/': () => [200, { id: 'test-survey' } as Partial<Survey>],
                '/api/projects/:team/surveys/responses_count': () => [200, {}],
            },
        })
        preflightLogic.mount()
        await expectLogic(preflightLogic).toFinishAllListeners()
        preflightLogic.actions.loadPreflightSuccess({
            proprietary_features_available: true,
        } as unknown as PreflightStatus)

        const logic = surveyLogic({ id: 'test-survey' })
        logic.mount()
        logic.actions.loadSurveySuccess({ id: 'test-survey', name: 'Test survey', questions: [] } as unknown as Survey)

        render(
            <BindLogic logic={surveyLogic} props={{ id: 'test-survey' }}>
                <SurveyTranslations />
            </BindLogic>
        )

        const button = screen.getByRole('button', { name: 'Translate with AI' })
        expect(button).toHaveAttribute('aria-disabled', 'true')
        await userEvent.hover(button)
        expect(await screen.findByText('Add or select a language before generating translations')).toBeInTheDocument()
    })
})

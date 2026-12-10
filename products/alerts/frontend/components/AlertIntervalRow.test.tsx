import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BuiltLogic, MakeLogicType, kea, path, props, useActions, useValues } from 'kea'
import { Form, forms } from 'kea-forms'

import { preflightLogic } from 'lib/logic/preflightLogic'

import { AlertConditionType, InsightThresholdType } from '~/queries/schema/schema-general'
import { getByDataAttr } from '~/test/byDataAttr'
import { initKeaTests } from '~/test/init'
import { PreflightStatus } from '~/types'

import { AlertFormType } from 'products/alerts/frontend/logic/alertFormLogic'

import { AlertIntervalRow } from './AlertIntervalRow'

const intervalForm = {
    name: 'Interval alert',
    enabled: true,
    config: { type: 'TrendsAlertConfig', series_index: 0 },
    condition: { type: AlertConditionType.ABSOLUTE_VALUE },
    threshold: {
        configuration: {
            type: InsightThresholdType.ABSOLUTE,
            bounds: { upper: 60 },
        },
    },
    calculation_interval: 'daily',
} as AlertFormType

type testFormLogicType = MakeLogicType<
    { testForm: AlertFormType },
    {
        setTestFormValue: (name: string, value: AlertFormType[keyof AlertFormType]) => void
        setTestFormValues: (values: Partial<AlertFormType>) => void
    },
    { form: AlertFormType }
>

const testFormLogic = kea<testFormLogicType>([
    path(['tests', 'alertIntervalRowForm']),
    props({} as { form: AlertFormType }),
    forms(({ props }) => ({ testForm: { defaults: props.form } })),
])

function IntervalRowHarness({ logic }: { logic: BuiltLogic<testFormLogicType> }): JSX.Element {
    const { testForm } = useValues(logic)
    const { setTestFormValue } = useActions(logic)
    return (
        <Form logic={testFormLogic} props={{ form: intervalForm }} formKey="testForm">
            <AlertIntervalRow
                alertForm={testForm}
                creatingNewAlert
                alert={null}
                trendInterval="day"
                nextPlannedEvaluationStale={false}
                canCheckOngoingInterval
                onSetAlertFormValue={setTestFormValue}
            />
        </Form>
    )
}

describe('AlertIntervalRow', () => {
    afterEach(cleanup)

    it.each([false, true])(
        'lists restricted intervals as disabled only when proprietary features are available=%s',
        (available) => {
            initKeaTests()
            preflightLogic.actions.loadPreflightSuccess({
                proprietary_features_available: available,
            } as PreflightStatus)
            const logic = testFormLogic({ form: intervalForm })
            logic.mount()
            logic.actions.setTestFormValues(intervalForm)

            render(<IntervalRowHarness logic={logic} />)

            fireEvent.click(getByDataAttr(document.body, 'alertForm-calculation-interval'))
            const realTime = screen.getByText('in real time')
            const fifteenMinutes = screen.getByText('15 minutes')
            if (available) {
                expect(realTime.closest('[aria-disabled="true"]')).toBeNull()
                expect(fifteenMinutes.closest('[aria-disabled="true"]')).toBeNull()
            } else {
                expect(realTime.closest('[aria-disabled="true"]')).not.toBeNull()
                expect(fifteenMinutes.closest('[aria-disabled="true"]')).not.toBeNull()
                expect(document.body.textContent).not.toMatch(/Boost|Scale|Enterprise/)
            }
        }
    )
})

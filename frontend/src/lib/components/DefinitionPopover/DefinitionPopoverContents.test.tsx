import '@testing-library/jest-dom'

import { render, screen } from '@testing-library/react'

import { PropertyStatusControl } from './DefinitionPopoverContents'

describe('PropertyStatusControl', () => {
    it('disables every option when disabledReason is set', () => {
        render(
            <PropertyStatusControl
                verified={false}
                hidden={false}
                showHiddenOption
                allowVerification
                isProperty={false}
                onChange={jest.fn()}
                disabledReason="Unavailable on this installation"
            />
        )

        const buttons = screen.getAllByRole('button')
        expect(buttons).toHaveLength(3)
        for (const button of buttons) {
            expect(button).toHaveAttribute('aria-disabled', 'true')
        }
    })
})

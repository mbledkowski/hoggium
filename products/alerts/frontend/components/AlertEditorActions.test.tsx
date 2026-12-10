import { cleanup, render, screen } from '@testing-library/react'

import { AlertEditorActions } from './AlertEditor'
import { QuillAlertEditorActions } from './QuillAlertEditorActions'

const REASON = 'This feature is unavailable on this installation'

describe('alert editor save buttons', () => {
    afterEach(cleanup)

    it.each([
        ['LemonUI', AlertEditorActions],
        ['quill', QuillAlertEditorActions],
    ])('%s: Save is disabled with the blocked reason, which wins over unsaved changes', (_, Actions) => {
        const { rerender } = render(
            <Actions isEditing isSubmitting={false} hasChanges={true} saveBlockedReason={REASON} />
        )

        const save = screen.getByRole('button', { name: 'Save' })
        expect(save.getAttribute('aria-disabled')).toBe('true')

        rerender(<Actions isEditing isSubmitting={false} hasChanges={true} saveBlockedReason={undefined} />)
        expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).not.toBe('true')
    })
})

import { useActions, useValues } from 'kea'
import { useEffect } from 'react'

import { LemonButton } from '@posthog/lemon-ui'

import { LemonModal } from 'lib/lemon-ui/LemonModal'
import { preflightLogic } from 'lib/logic/preflightLogic'

import { addExperimentsToNotebookModalLogic } from '../AddExperimentsToNotebookModal/addExperimentsToNotebookModalLogic'
import { ExperimentsNotebookTable } from '../AddExperimentsToNotebookModal/ExperimentsNotebookTable'

export type MarkdownNotebookExperimentPickerProps = {
    isOpen: boolean
    title?: string
    onClose: () => void
    onSelect: (experimentId: number) => void
}

export function MarkdownNotebookExperimentPicker({
    isOpen,
    title = 'Add experiment to notebook',
    onClose,
    onSelect,
}: MarkdownNotebookExperimentPickerProps): JSX.Element {
    const { proprietaryFeaturesDisabledReason } = useValues(preflightLogic)
    const { loadExperiments, closeModal } = useActions(addExperimentsToNotebookModalLogic)

    // The table reads from the shared experiments logic, so this picker drives its lifecycle: load on
    // open, and reset filters on close so a stale search query doesn't carry over to the next open.
    // `closeModal` resets the filters without triggering a fetch (no listener).
    useEffect(() => {
        if (isOpen && !proprietaryFeaturesDisabledReason) {
            loadExperiments()
        } else {
            closeModal()
        }
    }, [isOpen, loadExperiments, closeModal, proprietaryFeaturesDisabledReason])

    return (
        <LemonModal
            title={title}
            onClose={onClose}
            isOpen={isOpen}
            footer={
                <LemonButton type="secondary" data-attr="markdown-notebook-experiment-cancel" onClick={onClose}>
                    Close
                </LemonButton>
            }
        >
            {proprietaryFeaturesDisabledReason ? (
                <p>{proprietaryFeaturesDisabledReason}</p>
            ) : (
                <ExperimentsNotebookTable onSelect={onSelect} />
            )}
        </LemonModal>
    )
}

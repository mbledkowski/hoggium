import {
    Button,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from '@hoggium/quill-primitives'

import { IconDocument } from '@posthog/icons'

export function WizardRunsEmptyState({
    onOpenLibrary,
    disabledReason,
}: {
    onOpenLibrary: () => void
    disabledReason?: string
}): JSX.Element {
    return (
        <Empty className="min-h-[440px] justify-center py-16">
            <EmptyHeader>
                <EmptyMedia variant="icon">
                    <IconDocument />
                </EmptyMedia>
                <EmptyTitle>No Wizard runs yet</EmptyTitle>
                <EmptyDescription>Choose a program from the Wizard Library to start a cloud run.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
                <Button
                    variant="primary"
                    onClick={() => {
                        if (!disabledReason) {
                            onOpenLibrary()
                        }
                    }}
                    disabledReason={disabledReason}
                >
                    Open Wizard Library
                </Button>
            </EmptyContent>
        </Empty>
    )
}

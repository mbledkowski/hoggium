import { ReactNode } from 'react'

import { Text } from '@hoggium/quill'

export function MutedCellText({ children }: { children: ReactNode }): JSX.Element {
    return (
        <Text size="xs" variant="muted" className="whitespace-nowrap">
            {children}
        </Text>
    )
}

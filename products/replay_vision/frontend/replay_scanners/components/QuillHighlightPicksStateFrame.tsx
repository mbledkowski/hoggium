import { ComponentType, ReactNode } from 'react'

import { cn } from 'lib/utils/css-classes'

interface QuillHighlightPicksStateFrameProps {
    size: 'small' | 'large'
    icon: ComponentType<{ className?: string }>
    title: ReactNode
    body: ReactNode
    children?: ReactNode
    footer?: ReactNode
    dataAttr: string
}

export function QuillHighlightPicksStateFrame({
    size,
    icon: Icon,
    title,
    body,
    children,
    footer,
    dataAttr,
}: QuillHighlightPicksStateFrameProps): JSX.Element {
    const large = size === 'large'
    return (
        <div
            data-quill
            className={cn(
                'flex flex-col items-center gap-2 text-center text-muted-foreground',
                large ? 'rounded border border-border bg-background p-8 text-sm' : 'p-4 text-xs'
            )}
            data-attr={dataAttr}
        >
            <Icon className="text-muted text-4xl mb-4" />
            <span className={cn('font-semibold text-foreground', large ? 'text-lg' : 'text-sm')}>{title}</span>
            <span className="max-w-lg">{body}</span>
            {children && <div className="mt-1 flex w-full max-w-xs flex-col items-stretch gap-2">{children}</div>}
            {footer}
        </div>
    )
}

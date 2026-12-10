import { forwardRef } from 'react'

import type { WrappedCardKey } from './storyCards'
import { CARD_THEMES, type WrappedCardTheme } from './wrappedTheme'

export interface WrappedCardProps {
    cardKey: WrappedCardKey
    kicker: string
    children: React.ReactNode
    // For a card whose data picks its ground, in place of the card's fixed theme.
    theme?: WrappedCardTheme
}

/** The poster every story card sits on: its ground and a small heading. */
export const WrappedCard = forwardRef<HTMLDivElement, WrappedCardProps>(function WrappedCard(
    { cardKey, kicker, children, theme = CARD_THEMES[cardKey] },
    ref
): JSX.Element {
    return (
        <div
            ref={ref}
            className="MCPWrapped__card"
            style={{ background: theme.background }}
            data-attr={`mcp-wrapped-card-${cardKey}`}
        >
            <span className="MCPWrapped__rise font-mono text-xs uppercase tracking-wider opacity-80">{kicker}</span>
            {children}
        </div>
    )
})

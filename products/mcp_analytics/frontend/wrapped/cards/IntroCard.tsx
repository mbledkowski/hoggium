import { IconMCP } from '@posthog/icons'

import type { MCPWrappedIntroCardApi } from '../../generated/api.schemas'
import { formatMonth } from '../storyCards'
import { WrappedCard } from '../WrappedCard'

/** The cover of the story: whose server it is and the year in big type. */
export function IntroCard({
    card,
    projectName,
    year,
}: {
    card: MCPWrappedIntroCardApi
    projectName: string
    year: number
}): JSX.Element {
    return (
        <WrappedCard cardKey="intro" kicker={`MCP Wrapped ${year}`}>
            <div className="MCPWrapped__rise">
                <div className="text-2xl font-semibold leading-tight">{projectName} MCP server in</div>
                <h2 className="m-0 text-8xl font-semibold leading-none tracking-tight tabular-nums">{year}</h2>
            </div>
            <p className="MCPWrapped__rise m-0 text-base">
                Tracked with MCP analytics since{' '}
                <span className="MCPWrapped__mark">{formatMonth(card.tracked_since)}</span>. Here's how AI agents used
                it.
            </p>
            <div className="MCPWrapped__pop flex min-h-0 flex-1 items-center justify-center">
                <span className="flex size-28 items-center justify-center rounded-full bg-white/15">
                    <IconMCP className="size-14" />
                </span>
            </div>
        </WrappedCard>
    )
}

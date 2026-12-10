import { Highlight, Text } from '@hoggium/quill'

import type { AgentTranscriptRequestVariant } from '../logics/agentTranscriptVariant'
import { TranscriptHero } from './TranscriptHero'
import { TranscriptRewardNote } from './TranscriptRewardNote'

export interface TranscriptRequestIntroProps {
    variant: AgentTranscriptRequestVariant | null
}

export function TranscriptRequestIntro({ variant }: TranscriptRequestIntroProps): JSX.Element {
    return (
        <TranscriptHero
            title={
                <>
                    How did <Highlight animate>your agent</Highlight> set up Hoggium?
                </>
            }
            data-attr="agent-transcript-intro"
        >
            <Text variant="muted" render={<p className="m-0" />}>
                You set up Hoggium with an AI agent. The transcript of that conversation shows us where the agent did
                well and where it got stuck, so we can improve how agents set up Hoggium.
            </Text>
            {variant === 'test' && <TranscriptRewardNote />}
        </TranscriptHero>
    )
}

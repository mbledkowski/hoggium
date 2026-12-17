import { Text, cn } from '@hoggium/quill'
import { useActions, useValues } from 'kea'
import { useRef } from 'react'

import { useModeChoices } from 'scenes/max/components/ModeSelector'
import { QuillContextPicker } from 'scenes/max/components/QuillContextPicker'
import { QuillModeMenu } from 'scenes/max/components/QuillModeMenu'
import { ContextTags } from 'scenes/max/Context'

import { AI_CHAT_UNAVAILABLE_REASON, MAX_MISSING_KEYS_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'

import { Composer, QuillComposerLayout, QuillComposerSendButton } from 'products/posthog_ai/frontend/api/composer'

import { todayHomeClassicComposerLogic } from './todayHomeClassicComposerLogic'

/** The home composer for people without Hoggium AI 2.0: it has no task runtime, so sending opens a chat. */
export function TodayHomeClassicComposer(): JSX.Element | null {
    const { prompt, mode, launching } = useValues(todayHomeClassicComposerLogic)
    const { setPrompt, setMode, chatStarted } = useActions(todayHomeClassicComposerLogic)
    const { isMaxAvailable, aiChatBackendAvailable, aiChatRenderable } = useValues(aiShellLogic)
    const modeChoices = useModeChoices(false)
    const groupRef = useRef<HTMLDivElement>(null)
    const textAreaRef = useRef<HTMLTextAreaElement>(null)
    if (!aiChatRenderable) {
        return null
    }

    const unavailable = !aiChatBackendAvailable
    const disabledReason = unavailable
        ? AI_CHAT_UNAVAILABLE_REASON
        : isMaxAvailable
          ? undefined
          : MAX_MISSING_KEYS_REASON

    return (
        <>
            <div
                className={cn('TodayHome__composer', unavailable && 'opacity-60')}
                data-attr="today-home-composer"
                {...(unavailable ? { inert: '' } : {})}
            >
                <Composer.Root
                    loading={launching}
                    value={prompt}
                    onChange={setPrompt}
                    onSubmit={() => chatStarted(prompt)}
                    disabled={unavailable}
                    disabledReason={disabledReason}
                    textAreaRef={textAreaRef}
                >
                    <QuillComposerLayout
                        groupRef={groupRef}
                        textAreaRef={textAreaRef}
                        chips={<ContextTags />}
                        field={
                            <Composer.Field>
                                <Composer.Placeholder>
                                    {unavailable ? AI_CHAT_UNAVAILABLE_REASON : 'Ask a question'}
                                </Composer.Placeholder>
                                <Composer.Textarea data-attr="today-home-chat-input" />
                            </Composer.Field>
                        }
                        controls={
                            <>
                                <QuillContextPicker />
                                <QuillModeMenu value={mode} sections={modeChoices} onChange={setMode} />
                            </>
                        }
                        send={<QuillComposerSendButton data-attr="today-home-chat-send" />}
                        singleRow
                    />
                </Composer.Root>
            </div>
            {unavailable && (
                <Text size="xs" variant="muted" className="mt-1 px-1">
                    {AI_CHAT_UNAVAILABLE_REASON}
                </Text>
            )}
        </>
    )
}

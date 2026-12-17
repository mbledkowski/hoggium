import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@hoggium/quill'
import { useValues } from 'kea'
import { router } from 'kea-router'

import { IconPlus } from '@posthog/icons'

import { LinkPrimitive } from 'lib/lemon-ui/Link'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'

import { todayNewChatUrl } from './todayShellLogic'

export function TodayNewChatButton(): JSX.Element | null {
    const { location, searchParams } = useValues(router)
    const { effectivePhaiView, aiChatBackendAvailable, aiChatRenderable } = useValues(aiShellLogic)
    // Production builds omit the unavailable new-chat entry point entirely.
    if (!aiChatRenderable) {
        return null
    }
    const newChatUrl = todayNewChatUrl(effectivePhaiView)
    // A legacy chat in progress also sits on `/ai`, with its id in `chat`.
    const starting = location.pathname.endsWith(newChatUrl) && !searchParams.chat && !searchParams.task

    return (
        <Tooltip>
            {aiChatBackendAvailable ? (
                <TooltipTrigger
                    delay={0}
                    render={
                        <Button
                            size="icon"
                            variant="outline"
                            render={<LinkPrimitive to={newChatUrl} />}
                            aria-current={starting ? 'page' : undefined}
                            aria-label="New chat"
                            data-attr="today-new-chat-header"
                        />
                    }
                >
                    <IconPlus />
                </TooltipTrigger>
            ) : (
                // Disabled rather than hidden, so the button's place still says AI lives here once it is set up.
                <TooltipTrigger
                    delay={0}
                    render={
                        <Button
                            size="icon"
                            variant="outline"
                            disabled
                            aria-label={`New chat. ${AI_CHAT_UNAVAILABLE_REASON}`}
                            data-attr="today-new-chat-header"
                        />
                    }
                >
                    <IconPlus />
                </TooltipTrigger>
            )}
            <TooltipContent>{aiChatBackendAvailable ? 'New chat' : AI_CHAT_UNAVAILABLE_REASON}</TooltipContent>
        </Tooltip>
    )
}

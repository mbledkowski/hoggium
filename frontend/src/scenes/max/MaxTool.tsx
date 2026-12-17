import clsx from 'clsx'
import { useValues } from 'kea'
import React from 'react'

import { IconPlusSmall, IconSparkles, IconWrench } from '@posthog/icons'
import { Tooltip } from '@posthog/lemon-ui'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'

import type { ToolDefinition, ToolRegistration } from './max-constants'
import { useMaxTool } from './useMaxTool'

export interface MaxToolProps extends Omit<ToolRegistration, 'name' | 'description'> {
    /** The child element(s) that will be wrapped by this component */
    children: React.ReactNode | (({ toolAvailable }: { toolAvailable: boolean }) => React.ReactNode)
    /** Whether MaxTool functionality is active. When false, just renders children without MaxTool wrapper. */
    active?: boolean
    initialMaxPrompt?: string
    onMaxOpen?: () => void
    className?: string
    position?: 'top-right' | 'bottom-right' | 'top-left' | 'bottom-left'
}

function toolTooltipTitle(definition: ToolDefinition, isMaxOpen: boolean): JSX.Element {
    return !isMaxOpen ? (
        <>
            <IconSparkles className="mr-1.5" />
            {definition.name} with Hoggium AI
        </>
    ) : (
        <>
            Hoggium AI can use this tool
            <br />
            <div className="flex items-center">
                {definition.icon || <IconWrench />}
                <i className="ml-1.5">{definition.name}</i>
            </div>
        </>
    )
}

/**
 * @deprecated MaxTool is deprecated and will be removed soon. Context aware AI will replace it. Talk to team-posthog-ai for future plans.
 */

export function MaxTool({
    identifier,
    context,
    contextDescription,
    introOverride,
    callback,
    suggestions,
    children: Children,
    active = true,
    initialMaxPrompt,
    onMaxOpen,
    className,
    position = 'top-right',
}: MaxToolProps): JSX.Element {
    const { aiChatBackendAvailable, aiChatRenderable } = useValues(aiShellLogic)
    const { definition, isMaxOpen, openMax } = useMaxTool({
        identifier,
        context,
        contextDescription,
        introOverride,
        callback,
        suggestions,
        active: active && aiChatRenderable,
        initialMaxPrompt,
        onMaxOpen,
    })

    // The button shows while the tool table loads, and the children keep their tree position so they never remount.
    const content = (
        <>
            {openMax && aiChatRenderable && (
                <Tooltip
                    title={
                        aiChatBackendAvailable
                            ? definition && toolTooltipTitle(definition, isMaxOpen)
                            : AI_CHAT_UNAVAILABLE_REASON
                    }
                    placement="top-end"
                    delayMs={0}
                >
                    <button
                        className={clsx(
                            'absolute z-[750] transition duration-50 -scale-x-100 rounded-lg border border-dashed size-7 backdrop-blur-[2px]',
                            position === 'top-right' && '-top-2 -right-2',
                            position === 'bottom-right' && '-bottom-2 -right-2',
                            position === 'top-left' && '-top-2 -left-2',
                            position === 'bottom-left' && '-bottom-2 -left-2',
                            aiChatBackendAvailable
                                ? 'cursor-pointer border-ai bg-ai/08 dark:bg-ai/20 hover:scale-y-110 hover:-scale-x-110'
                                : 'cursor-not-allowed border-border bg-fill-tertiary'
                        )}
                        type="button"
                        disabled={!aiChatBackendAvailable}
                        aria-label={aiChatBackendAvailable ? undefined : AI_CHAT_UNAVAILABLE_REASON}
                        onClick={openMax}
                    >
                        <IconPlusSmall
                            className={clsx(
                                'relative size-full p-0.5',
                                aiChatBackendAvailable ? 'text-ai dark:text-white' : 'text-muted'
                            )}
                        />
                    </button>
                </Tooltip>
            )}
            {typeof Children === 'function' ? (
                <Children toolAvailable={!!openMax && aiChatBackendAvailable} />
            ) : (
                Children
            )}
        </>
    )
    return (
        <div
            className={clsx(
                'relative flex flex-col',
                isMaxOpen && active && 'border border-ai -m-px rounded-[calc(var(--radius)+1px)]',
                className
            )}
        >
            {content}
        </div>
    )
}

export default MaxTool

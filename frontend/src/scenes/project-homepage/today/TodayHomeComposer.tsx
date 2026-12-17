import { Text, cn } from '@hoggium/quill'
import { useActions, useValues } from 'kea'

import { AI_CHAT_UNAVAILABLE_REASON, TASK_RUNNER_MISSING_KEY_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'

import { QuillTaskComposerSkeleton } from 'products/posthog_ai/frontend/api/composer'
import { EmbeddedTaskComposer } from 'products/posthog_ai/frontend/api/runner'

import { TODAY_HOME_PANEL_ID, todayHomeComposerLogic } from './todayHomeComposerLogic'
import { todayLogic } from './todayLogic'
import { TodayStarterSuggestions } from './TodayStarterSuggestions'

export function TodayHomeComposer(): JSX.Element | null {
    const { isNewProject } = useValues(todayLogic)
    const { prefillRequest } = useValues(todayHomeComposerLogic)
    const { homeTaskStarted } = useActions(todayHomeComposerLogic)
    const { isTaskRunnerAvailable, aiChatBackendAvailable, aiChatRenderable } = useValues(aiShellLogic)
    if (!aiChatRenderable) {
        return null
    }
    const unavailable = !aiChatBackendAvailable
    const disabledReason = unavailable
        ? AI_CHAT_UNAVAILABLE_REASON
        : isTaskRunnerAvailable
          ? undefined
          : TASK_RUNNER_MISSING_KEY_REASON

    return (
        <>
            <div
                className={cn('TodayHome__composer', unavailable && 'opacity-60')}
                data-attr="today-home-composer"
                {...(unavailable ? { inert: '' } : {})}
            >
                <EmbeddedTaskComposer
                    panelId={TODAY_HOME_PANEL_ID}
                    autoFocus={false}
                    onTaskCreated={homeTaskStarted}
                    prefillRequest={prefillRequest}
                    disabledReason={disabledReason}
                    fallback={<QuillTaskComposerSkeleton />}
                />
            </div>
            {unavailable && (
                <Text size="xs" variant="muted" className="mt-1 px-1">
                    {AI_CHAT_UNAVAILABLE_REASON}
                </Text>
            )}
            {isNewProject && !unavailable ? <TodayStarterSuggestions /> : null}
        </>
    )
}

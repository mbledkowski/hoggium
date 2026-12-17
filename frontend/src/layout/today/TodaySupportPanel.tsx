import {
    Button,
    Heading,
    Item,
    ItemContent,
    ItemDescription,
    ItemMedia,
    ItemTitle,
    Skeleton,
    Text,
    cn,
} from '@hoggium/quill'
import { useActions, useMountedLogic, useValues } from 'kea'

import { IconInfo } from '@posthog/icons'

import { FEATURE_FLAGS } from 'lib/constants'
import { billingLogic } from 'lib/logic/billing/billingLogic'
import { featureFlagLogic } from 'lib/logic/featureFlagLogic'
import { preflightLogic } from 'lib/logic/preflightLogic'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'
import { SidePanelTab } from '~/types'

import { QuillSupportTickets } from 'products/conversations/frontend/components/QuillSidePanel/QuillSupportTickets'
import {
    liveTicketsLogic,
    sidepanelTicketsLogic,
} from 'products/conversations/frontend/components/SidePanel/sidepanelTicketsLogic'

import { todayContextPanelLogic } from './todayContextPanelLogic'

// Set through the `support-message-override` feature flag, for times like an offsite or the holidays.
const SUPPORT_MESSAGE_OVERRIDE_TITLE = "We're making improvements:"
const SUPPORT_MESSAGE_OVERRIDE_BODY =
    "Many of our support engineers are attending an offsite (from 16th to 20th November) so we can make long-term enhancements. We're working different hours, so non-urgent inquiries may experience a slight delay. We'll be catching up from the 23rd and back to full speed shortly after!"

//Support post-offsite catch-up messaging
//const SUPPORT_MESSAGE_OVERRIDE_TITLE = "We're catching up on our support queue"
//const SUPPORT_MESSAGE_OVERRIDE_BODY =
//    'Our support engineers recently attended an offsite to make long-term enhancements to our support process. As a result, our response times are slightly delayed for some inquiries. Thanks for your patience as we work to get caught up!'

//Support Christmas messaging
//const SUPPORT_MESSAGE_OVERRIDE_TITLE = '🎄 🎅 Support during the holidays 🎁 ⛄'
//const SUPPORT_MESSAGE_OVERRIDE_BODY =
//    "We're offering reduced support while we celebrate the holidays. Responses may be slower than normal over the holiday period (22nd December to the 5th January). Thanks for your patience!"

export function TodaySupportPanel(): JSX.Element {
    const { preflight } = useValues(preflightLogic)
    const { aiChatBackendAvailable, aiChatRenderable } = useValues(aiShellLogic)
    const { billing, billingLoading } = useValues(billingLogic)
    useMountedLogic(liveTicketsLogic)
    const { canAccessTickets, canCreateTicket, view } = useValues(sidepanelTicketsLogic)
    const { featureFlags } = useValues(featureFlagLogic)
    const { togglePanelTab } = useActions(todayContextPanelLogic)

    const isCloudOrDev = preflight?.cloud || process.env.NODE_ENV === 'development'
    const billingLoaded = !billingLoading && billing !== undefined
    const showTickets = isCloudOrDev && canAccessTickets

    // An open ticket, a new ticket or recovery fills the panel on its own, so the thread and composer get the room.
    // An open ticket scrolls its own thread. The forms scroll as a whole, so Submit stays reachable in a short panel.
    if (showTickets && view !== 'list') {
        return (
            <div className={cn('flex min-h-0 flex-1 flex-col p-3', view !== 'ticket' && 'overflow-y-auto')}>
                <QuillSupportTickets />
            </div>
        )
    }

    return (
        <div className="min-h-0 flex-1 overflow-y-auto scroll-mask-y-4 scroll-py-4">
            <div className="mx-auto flex w-full max-w-160 flex-col gap-6 p-4">
                {!billingLoaded ? (
                    <div className="flex flex-col gap-2">
                        <Skeleton className="h-5 w-1/3" />
                        <Skeleton className="h-16" />
                    </div>
                ) : (
                    <>
                        {isCloudOrDev && aiChatRenderable && (
                            <section className="flex flex-col gap-2">
                                <Heading size="sm" render={<h3 className="m-0" />}>
                                    Chat with Hoggium AI
                                </Heading>
                                <Text size="xs" variant="muted">
                                    {aiChatBackendAvailable
                                        ? "Hoggium AI can answer most questions by reading this instance's docs, and can write SQL queries, expressions and regex patterns."
                                        : `${AI_CHAT_UNAVAILABLE_REASON}.`}
                                </Text>
                                <Button
                                    variant="primary"
                                    disabledReason={aiChatBackendAvailable ? undefined : AI_CHAT_UNAVAILABLE_REASON}
                                    onClick={() => togglePanelTab(SidePanelTab.Max)}
                                    data-attr="support-panel-chat-with-ai"
                                >
                                    Chat with Hoggium AI
                                </Button>
                            </section>
                        )}

                        {showTickets ? (
                            <section className="flex flex-col gap-2">
                                <Heading size="sm" render={<h3 className="m-0" />}>
                                    {canCreateTicket ? 'Contact your instance administrator' : 'Your tickets'}
                                </Heading>
                                {featureFlags[FEATURE_FLAGS.SUPPORT_MESSAGE_OVERRIDE] && (
                                    <Item variant="outline" tone="info">
                                        <ItemMedia variant="icon">
                                            <IconInfo />
                                        </ItemMedia>
                                        <ItemContent>
                                            <ItemTitle>{SUPPORT_MESSAGE_OVERRIDE_TITLE}</ItemTitle>
                                            <ItemDescription className="line-clamp-none">
                                                {SUPPORT_MESSAGE_OVERRIDE_BODY}
                                            </ItemDescription>
                                        </ItemContent>
                                    </Item>
                                )}
                                <Text size="xs" variant="muted">
                                    {canCreateTicket
                                        ? aiChatBackendAvailable
                                            ? "Can't find what you need, and Hoggium AI couldn't help? Message our support engineers."
                                            : "Can't find what you need? Message our support engineers."
                                        : 'You can keep replying to tickets you already have open.'}
                                </Text>
                                <QuillSupportTickets />
                            </section>
                        ) : (
                            <section className="flex flex-col gap-2">
                                <Heading size="sm" render={<h3 className="m-0" />}>
                                    Support is not configured
                                </Heading>
                                <Text size="xs" variant="muted">
                                    This instance has no support sender configured. Your administrator can configure one
                                    explicitly.
                                </Text>
                            </section>
                        )}
                    </>
                )}
            </div>
        </div>
    )
}

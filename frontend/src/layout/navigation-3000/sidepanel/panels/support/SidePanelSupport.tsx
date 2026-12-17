import { useActions, useMountedLogic, useValues } from 'kea'
import React from 'react'

import { IconExpand45 } from '@posthog/icons'
import { LemonBanner, LemonButton } from '@posthog/lemon-ui'

import { FEATURE_FLAGS } from 'lib/constants'
import { billingLogic } from 'lib/logic/billing/billingLogic'
import { featureFlagLogic } from 'lib/logic/featureFlagLogic'
import { preflightLogic } from 'lib/logic/preflightLogic'
import { userLogic } from 'scenes/userLogic'

import { AI_CHAT_UNAVAILABLE_REASON, aiShellLogic } from '~/layout/ai/aiShellLogic'
import { SidePanelTab } from '~/types'

import { SidePanelTickets } from 'products/conversations/frontend/components/SidePanel/SidePanelTickets'
import {
    liveTicketsLogic,
    sidepanelTicketsLogic,
} from 'products/conversations/frontend/components/SidePanel/sidepanelTicketsLogic'

import { SidePanelPaneHeader } from '../../components/SidePanelPaneHeader'
import { SidePanelContentContainer } from '../../SidePanelContentContainer'
import { sidePanelStateLogic } from '../../sidePanelStateLogic'

const Section = ({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement => {
    return (
        <section className="mb-6">
            <>
                <h3>{title}</h3>
                {children}
            </>
        </section>
    )
}

// In order to set these turn on the `support-message-override` feature flag.

//Support offsite messaging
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

const SupportMessageOverride = (): JSX.Element | null => {
    const { featureFlags } = useValues(featureFlagLogic)

    if (!featureFlags[FEATURE_FLAGS.SUPPORT_MESSAGE_OVERRIDE]) {
        return null
    }

    return (
        <LemonBanner type="info" hideIcon={false} className="mb-3">
            <strong>{SUPPORT_MESSAGE_OVERRIDE_TITLE}</strong>
            <p className="mt-1 mb-0">{SUPPORT_MESSAGE_OVERRIDE_BODY}</p>
        </LemonBanner>
    )
}

// Table shown to free users on Help panel, instead of email button
export function SidePanelSupport(): JSX.Element {
    const { preflight } = useValues(preflightLogic)
    const { aiChatBackendAvailable, aiChatRenderable } = useValues(aiShellLogic)
    useValues(userLogic)
    const { openSidePanel, closeSidePanel } = useActions(sidePanelStateLogic)
    const { billing, billingLoading } = useValues(billingLogic)
    useMountedLogic(liveTicketsLogic)
    const { canAccessTickets, canCreateTicket, myTicketsUrl } = useValues(sidepanelTicketsLogic)

    const isCloudOrDev = preflight?.cloud || process.env.NODE_ENV === 'development'
    const showMaxAI = isCloudOrDev && aiChatRenderable
    const isBillingLoaded = !billingLoading && billing !== undefined
    const showTickets = isCloudOrDev && canAccessTickets

    return (
        <div className="SidePanelSupport contents">
            <SidePanelContentContainer>
                <SidePanelPaneHeader showCloseButton={false} title="Support">
                    {showTickets && (
                        <LemonButton
                            size="xsmall"
                            icon={<IconExpand45 />}
                            to={myTicketsUrl}
                            onClick={() => closeSidePanel()}
                            tooltip="View your tickets full screen"
                            // LemonButton's tooltip→aria-label fallback only applies to plain buttons,
                            // not links (`to` renders a Link), so an icon-only link needs it explicitly
                            aria-label="View your tickets full screen"
                            data-attr="support-panel-expand-tickets"
                        />
                    )}
                </SidePanelPaneHeader>
                <div className="p-0 justify-start flex-none px-1 max-w-160 w-full mx-auto flex flex-col">
                    {showMaxAI && isBillingLoaded && (
                        <Section title="Ask Hoggium AI">
                            <div>
                                {aiChatBackendAvailable ? (
                                    <>
                                        <p>Hoggium AI can answer most questions from this instance's docs.</p>
                                        <p>
                                            It can read this instance's docs, write SQL queries and expressions, and
                                            build regex patterns.
                                        </p>
                                    </>
                                ) : (
                                    <p>{AI_CHAT_UNAVAILABLE_REASON}.</p>
                                )}
                                <LemonButton
                                    type="primary"
                                    fullWidth
                                    center
                                    disabledReason={aiChatBackendAvailable ? undefined : AI_CHAT_UNAVAILABLE_REASON}
                                    onClick={() => {
                                        openSidePanel(SidePanelTab.Max)
                                    }}
                                    targetBlank={false}
                                    className="mt-2"
                                >
                                    Chat with Hoggium AI
                                </LemonButton>
                            </div>
                        </Section>
                    )}

                    {showTickets && isBillingLoaded && (
                        <Section title={canCreateTicket ? 'Contact your instance administrator' : 'Your tickets'}>
                            <SupportMessageOverride />
                            <p>
                                {canCreateTicket
                                    ? aiChatBackendAvailable
                                        ? "Can't find what you need and Hoggium AI unable to help? Message the support team for this instance."
                                        : "Can't find what you need? Message the support team for this instance."
                                    : 'You can keep replying to tickets you already have open.'}
                            </p>
                            <SidePanelTickets />
                        </Section>
                    )}

                    {!showTickets && isBillingLoaded && (
                        <Section title="Support is not configured">
                            <p>
                                This instance has no support sender configured. Your administrator can configure one
                                explicitly.
                            </p>
                        </Section>
                    )}
                </div>
            </SidePanelContentContainer>
        </div>
    )
}

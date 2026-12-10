import { useState } from 'react'

import { IconLightBulb } from '@posthog/icons'

import { WizardStep } from './surveyWizardLogic'

// Tips focused on increasing survey completion rates
const TIPS_BY_STEP: Record<WizardStep, string[]> = {
    template: [
        'NPS is best for measuring overall loyalty. Use it quarterly for meaningful trends.',
        'CSAT works great after specific interactions — support, purchase, feature use.',
        'PMF surveys help identify your most valuable users and understand your market fit.',
    ],
    questions: [
        'Shorter surveys get more completions. Every extra question is a chance for someone to drop off.',
        'Lead with your most important question — some users only answer the first one.',
        'Rating scales are easier to answer than open text. Save open-ended questions for the end.',
        'Make your first question dead simple. Save harder questions for engaged respondents.',
        'Be specific: "How was checkout?" beats "How was your experience?"',
        'Every field is friction. Only ask what you truly need to know.',
    ],
    where: [
        'Surveys work best after someone takes an action — signup, purchase, feature use.',
        "Landing pages are usually too early. Users haven't formed opinions yet.",
        'Returning visitors are more likely to respond than first-time visitors.',
        'Exit-intent surveys on pricing pages can capture valuable "why not buy" feedback.',
        'Show NPS surveys after users have experienced value, not immediately after signup.',
        'Dashboard and settings pages catch users who are already engaged with your product.',
    ],
    when: [
        'Give users a moment to orient before showing a survey. Immediate popups get dismissed reflexively.',
        'Trigger after success moments — completed tasks, achieved goals, resolved issues.',
        'Avoid interrupting active workflows. Survey during natural pauses instead.',
        'Event-based triggers tend to catch users at better moments than time-based ones.',
        'Good trigger moments: after purchase, finishing onboarding, or resolving a support ticket.',
        "Don't survey the same person too often. Quality drops when users feel over-surveyed.",
    ],
    appearance: [
        'Match your brand colors for a cohesive experience. Surveys that look native get more responses.',
        'Dark themes work great for developer tools and evening products. Light themes feel friendlier.',
        'High contrast between buttons and background makes the next action obvious.',
    ],
    success: [],
}

interface MaxTipProps {
    step: WizardStep
}

export function MaxTip({ step }: MaxTipProps): JSX.Element | null {
    const tips = TIPS_BY_STEP[step]

    // Pick a random tip index once when the component mounts for this step
    const [tipIndices] = useState<Record<string, number>>(() => ({
        template: Math.floor(Math.random() * TIPS_BY_STEP.template.length),
        questions: Math.floor(Math.random() * TIPS_BY_STEP.questions.length),
        where: Math.floor(Math.random() * TIPS_BY_STEP.where.length),
        when: Math.floor(Math.random() * TIPS_BY_STEP.when.length),
        appearance: Math.floor(Math.random() * TIPS_BY_STEP.appearance.length),
    }))

    const selectedTip = tips?.[tipIndices[step]] ?? null

    if (!selectedTip) {
        return null
    }

    return (
        <div className="flex items-center justify-center gap-2 mt-10 pt-6 border-t border-border">
            <IconLightBulb className="size-4 shrink-0 text-muted" />
            <span className="text-xs text-muted">{selectedTip}</span>
        </div>
    )
}

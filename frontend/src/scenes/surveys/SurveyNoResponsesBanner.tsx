import { ComponentType } from 'react'

import { IconClock, IconMessage, IconSearch } from '@posthog/icons'
import { LemonButton } from '@posthog/lemon-ui'

interface Props {
    type: 'question' | 'survey'
    isFiltered?: boolean
    onClearFilters?: () => void
    activeFilterTypes?: {
        dateRange?: boolean
        answerFilters?: boolean
        propertyFilters?: boolean
    }
}

type BannerVariant = 'filtered' | 'live' | 'empty'

interface BannerConfig {
    title: string
    description: string
    Icon: ComponentType<{ className?: string }>
}

function getBannerConfig(
    variant: BannerVariant,
    type: Props['type'],
    activeFilterTypes?: Props['activeFilterTypes']
): BannerConfig {
    switch (variant) {
        case 'filtered':
            return {
                title: 'No responses match current filters',
                description: `${getFilterBubbleText(activeFilterTypes)} to see matching responses.`,
                Icon: IconSearch,
            }
        case 'live':
            return {
                title: 'Your survey is live. Results will show up soon.',
                description:
                    'As soon as people answer this survey, you will see results here. Go relax, and check back soon.',
                Icon: IconClock,
            }
        case 'empty':
            return {
                title: `No responses for this ${type}`,
                description: `Once people start responding to your ${type}, their answers will appear here.`,
                Icon: IconMessage,
            }
    }
}

const QUICK_TIPS = [
    {
        title: 'Start with one key question',
        description: 'Long surveys drop completion rates quickly. Keep the first ask simple and focused.',
    },
    {
        title: 'Ask at the right moment',
        description: 'Trigger after value moments like signup completion, feature usage, or a purchase.',
    },
    {
        title: 'Set context in one sentence',
        description: 'Explain why feedback matters so people feel their answer will lead to action.',
    },
]

export function SurveyNoResponsesBanner({
    type,
    isFiltered = false,
    onClearFilters,
    activeFilterTypes,
}: Props): JSX.Element {
    const variant: BannerVariant = isFiltered ? 'filtered' : type === 'survey' ? 'live' : 'empty'
    const { title, description, Icon } = getBannerConfig(variant, type, activeFilterTypes)

    return (
        <div className="w-full rounded flex flex-col items-center justify-center gap-5 py-8">
            <Icon className="text-4xl text-muted" />
            <div className="text-center max-w-2xl space-y-1">
                <h3 className="text-lg font-semibold m-0">{title}</h3>
                <p className="text-sm text-muted m-0">{description}</p>
            </div>
            {variant === 'live' && (
                <div className="w-full max-w-2xl px-4">
                    <div className="text-sm font-medium text-primary mb-2 text-center">
                        Quick ways to get first responses
                    </div>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                        {QUICK_TIPS.map((tip, index) => (
                            <div key={tip.title} className="rounded-lg border border-border p-3 text-left">
                                <div className="mb-2 flex items-center gap-2">
                                    <span className="inline-flex size-5 items-center justify-center rounded-full border border-border text-xs text-secondary">
                                        {index + 1}
                                    </span>
                                    <span className="text-sm font-medium text-primary">{tip.title}</span>
                                </div>
                                <p className="m-0 text-xs text-secondary">{tip.description}</p>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            {isFiltered && onClearFilters && (
                <LemonButton type="secondary" size="small" onClick={onClearFilters}>
                    Clear current filters
                </LemonButton>
            )}
        </div>
    )
}

function getFilterBubbleText(activeFilterTypes?: Props['activeFilterTypes']): string {
    if (!activeFilterTypes) {
        return 'Try adjusting your filters'
    }
    const { dateRange, answerFilters, propertyFilters } = activeFilterTypes
    const activeCount = [dateRange, answerFilters, propertyFilters].filter(Boolean).length
    if (activeCount > 1) {
        return 'Try adjusting your filters'
    }
    if (dateRange) {
        return 'Try a wider date range'
    }
    if (answerFilters) {
        return 'Try different answer filters'
    }
    if (propertyFilters) {
        return 'Try fewer property filters'
    }
    return 'Try adjusting your filters'
}

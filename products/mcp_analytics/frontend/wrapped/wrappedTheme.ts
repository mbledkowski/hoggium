import { ComponentType } from 'react'

import {
    IconBolt,
    IconCalendar,
    IconClock,
    IconCompass,
    IconRocket,
    IconShield,
    IconStar,
    IconWrench,
} from '@posthog/icons'

import type { ArchetypeEnumApi } from '../generated/api.schemas'
import type { DayPart, ReliabilityTier, SpeedTier, WrappedCardKey } from './storyCards'

export interface WrappedCardTheme {
    background: string
}

// Each card is one bright color, the same in light and dark mode. White text holds 4.5:1 or better on all of
// them, enough for both the large type and small labels the cards use.
const GROUNDS = {
    blue: '#2563eb',
    cobalt: '#1d4ed8',
    violet: '#6d28d9',
    purple: '#7e22ce',
    tangerine: '#c2410c',
    coral: '#dc2626',
} as const

/** The sky at the busiest hour: an orange sunrise, a blue day, a purple evening or a deep blue night. */
export const RUSH_HOUR_THEMES: Record<DayPart, WrappedCardTheme> = {
    morning: { background: GROUNDS.tangerine },
    day: { background: GROUNDS.blue },
    evening: { background: GROUNDS.purple },
    night: { background: GROUNDS.cobalt },
}

/** Violet for a healthy year, orange for a bumpy one, red for a rough one. */
export const RELIABILITY_THEMES: Record<ReliabilityTier, WrappedCardTheme> = {
    healthy: { background: GROUNDS.violet },
    bumpy: { background: GROUNDS.tangerine },
    rough: { background: GROUNDS.coral },
}

/** Cobalt for quick answers, a lighter blue for steady ones, purple for slow ones. */
export const SPEED_THEMES: Record<SpeedTier, WrappedCardTheme> = {
    fast: { background: GROUNDS.cobalt },
    steady: { background: GROUNDS.blue },
    slow: { background: GROUNDS.purple },
}

export const ARCHETYPE_ICONS: Record<ArchetypeEnumApi, ComponentType<{ className?: string }>> = {
    one_hit_wonder: IconStar,
    swiss_army_knife: IconWrench,
    night_owl: IconClock,
    weekend_warrior: IconCalendar,
    speed_demon: IconBolt,
    rocket: IconRocket,
    superhero: IconShield,
    all_rounder: IconCompass,
}

const ARCHETYPE_COLORS: Record<ArchetypeEnumApi, string> = {
    one_hit_wonder: GROUNDS.purple,
    swiss_army_knife: GROUNDS.cobalt,
    night_owl: GROUNDS.violet,
    weekend_warrior: GROUNDS.blue,
    speed_demon: GROUNDS.tangerine,
    rocket: GROUNDS.violet,
    superhero: GROUNDS.coral,
    all_rounder: GROUNDS.purple,
}

export function archetypeTheme(archetype: ArchetypeEnumApi): WrappedCardTheme {
    return {
        background: ARCHETYPE_COLORS[archetype],
    }
}

/** The poster, in the intro card's blue so the story ends the way it opens. */
export function shareTheme(): WrappedCardTheme {
    return {
        background: GROUNDS.blue,
    }
}

/** The theme for each card when it has no data of its own to pick one, and for the cards with one subject. */
export const CARD_THEMES: Record<WrappedCardKey, WrappedCardTheme> = {
    intro: { background: GROUNDS.blue },
    tool_calls: { background: GROUNDS.violet },
    top_tools: { background: GROUNDS.cobalt },
    apps: { background: GROUNDS.purple },
    labs: { background: GROUNDS.tangerine },
    models: { background: GROUNDS.violet },
    rush_hour: RUSH_HOUR_THEMES.evening,
    reliability: RELIABILITY_THEMES.healthy,
    speed: SPEED_THEMES.fast,
    archetype: archetypeTheme('all_rounder'),
    share: shareTheme(),
}

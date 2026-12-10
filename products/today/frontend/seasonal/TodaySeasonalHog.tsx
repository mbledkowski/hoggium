import { RefObject } from 'react'

import type { SeasonalChecklistApi } from '../generated/api.schemas'
import { TodaySeasonalOpenButton } from './TodaySeasonalOpenButton'

export function TodaySeasonalHog({
    checklist,
}: {
    checklist: SeasonalChecklistApi
    cardRef: RefObject<HTMLDivElement>
}): JSX.Element {
    return <TodaySeasonalOpenButton label={checklist.bubble} />
}

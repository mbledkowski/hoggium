import { PieChart } from '@hoggium/quill-charts'
import { useMemo } from 'react'

import { clickFromSeries } from '../../chartClick'
import { categoriesFromFrames } from '../../data/frameShapes'
import { useSharedCategoryColors } from '../../data/useTimeSeriesChart'
import type { NoOptions, VizProps } from '../../vizTypes'

export function PieViz({ frames, onItemClick }: VizProps<NoOptions>): JSX.Element {
    const series = useSharedCategoryColors(useMemo(() => categoriesFromFrames(frames), [frames]))
    return (
        <PieChart
            series={series}
            onSliceClick={onItemClick && (({ series, value }) => onItemClick(clickFromSeries(series, value)))}
        />
    )
}

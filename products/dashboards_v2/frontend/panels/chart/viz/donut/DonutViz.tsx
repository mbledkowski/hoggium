import { PieChart, type PieChartConfig } from '@hoggium/quill-charts'
import { useMemo } from 'react'

import { DonutCenterLabel } from 'lib/charts/DonutCenterLabel'
import { humanFriendlyNumber } from 'lib/utils/numbers'

import { clickFromSeries } from '../../chartClick'
import { categoriesFromFrames } from '../../data/frameShapes'
import { useSharedCategoryColors } from '../../data/useTimeSeriesChart'
import type { NoOptions, VizProps } from '../../vizTypes'

const DONUT_CONFIG: PieChartConfig = { innerRadiusRatio: 0.6 }

export function DonutViz({ frames, onItemClick }: VizProps<NoOptions>): JSX.Element {
    const series = useSharedCategoryColors(useMemo(() => categoriesFromFrames(frames), [frames]))
    const total = series.reduce((sum, one) => sum + one.data[0], 0)
    return (
        <PieChart
            series={series}
            config={DONUT_CONFIG}
            centerLabel={<DonutCenterLabel>{humanFriendlyNumber(total)}</DonutCenterLabel>}
            onSliceClick={onItemClick && (({ series, value }) => onItemClick(clickFromSeries(series, value)))}
        />
    )
}

import { getMetricSource, GroupUsageMetric, UsageMetricFiltersDataWarehouse } from './usageMetricsConfigLogic'

export function usageMetricDisplayLabel(metric: GroupUsageMetric): string {
    return metric.display === 'sparkline' ? 'Sparkline' : 'Number'
}

export function usageMetricSourceLabel(metric: GroupUsageMetric): string {
    const source = getMetricSource(metric.filters)
    if (source === 'data_warehouse') {
        const dwFilters = metric.filters as UsageMetricFiltersDataWarehouse
        return `Warehouse · ${dwFilters?.table_name ?? '(unknown table)'}`
    }
    return 'Events'
}

export function usageMetricCalculationLabel(metric: GroupUsageMetric): string {
    if (metric.math === 'sum') {
        return `Sum of ${metric.math_property ?? '(unknown)'}`
    }
    return 'Count'
}

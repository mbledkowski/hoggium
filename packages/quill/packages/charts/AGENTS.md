# Charts agent reference

`@hoggium/quill-charts` renders charts on canvas with React DOM overlays. It ships no CSS and reads quill CSS variables at runtime. Read [the package source](./src/) and the chart's adjacent story for props and examples. Read [the chart behavior guide](./src/docs/chart-types.md) when selecting or configuring a chart.

## Choosing a chart

| Chart                                 | Use when                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------- |
| `LineChart`                           | Categorical trends, fills, and confidence ribbons.                                       |
| `TimeSeriesLineChart`                 | Trends with ISO date labels, timezone-aware axes, and time-series overlays.              |
| `BarChart` / `TimeSeriesBarChart`     | Categorical or time-series comparisons, including grouped, stacked, and percent layouts. |
| `ComboChart` / `TimeSeriesComboChart` | Mixed bar, line, and area series.                                                        |
| `FunnelChart`                         | Funnel steps and drop-off.                                                               |
| `PieChart` / `ProportionBar`          | Part-to-whole comparison as a pie, donut, or flat 100% bar.                              |
| `BarList` / `StackedBarList`          | Ranked rows or rows with stacked values.                                                 |
| `ScatterChart`                        | Points on two continuous numeric axes.                                                   |
| `BoxPlot` / `ViolinPlot`              | Distribution summaries or raw observation distributions.                                 |
| `Heatmap`                             | A two-dimensional density grid.                                                          |
| `ChoroplethMap`                       | Values by country or region.                                                             |
| `SankeyChart`                         | Flow between stages in an acyclic graph.                                                 |
| `FlameGraph`                          | Nested totals such as call trees.                                                        |
| `SlopeChart`                          | Change between two points.                                                               |
| `Sparkline`                           | A small inline trend without axes.                                                       |
| `Gauge`                               | One value against a range and thresholds.                                                |

For a headline statistic with change and sparkline, use `Metric` from `@hoggium/quill-components/metric`. For share of total over time, use `TimeSeriesLineChart` with fill and `percentStackView`, or `TimeSeriesBarChart` with `barLayout: 'percent'`.

## Theme and sizing

`useChartTheme()` reads CSS variables and tracks theme changes. Pass its value through `ChartThemeProvider` at the app root or pass `theme` to a chart. Without either, charts use CSS variables. Prefer palette assignment by omitting a series color. Explicit line, area, and bar colors must be concrete colors, not unresolved `var(...)`; heatmap, scatter, and Sankey resolve CSS variables themselves.

Charts fill their container. Give the parent real dimensions, including explicit height; a zero-height flex child renders nothing. The top or bottom legend height cap also requires an explicit container height. `Sparkline` accepts its own width and height.

## Data and composition

- Series keys identify series for React and stacking. Labels must be unique: duplicates collapse onto the same x position and can draw backwards. Use ISO dates for time-series keys, then format them for display.
- `overlay: true` excludes a derived series from stacking and the baseline. Use typed `Series<MyMeta>` to carry metadata to tooltips and click handlers.
- Compose built-in overlays as chart children. Custom overlays use `useChartLayout()` and `useChartHover()`; add `data-hog-charts-interactive-overlay` to an overlay that handles pointer input so it does not compete with the tooltip. Read [the overlay guide](./src/docs/overlays.md) when building one.
- Configure the built-in tooltip with `config.tooltip`; the `tooltip` render prop replaces its content. A pinned tooltip's `onRowClick` requires `pinnable`; call `ctx.onUnpin()` before opening a modal. On stacked bars, use `hoveredSeriesKey` to identify the segment. Read [the tooltip guide](./src/docs/tooltips.md) when customizing it.
- `config.legend` supplies the built-in legend. Plain click isolates and modifier click toggles. Read [the legend guide](./src/docs/legend.md) for controlled state or custom rows.
- Read [the axes guide](./src/docs/axes.md) when configuring formats, domains, or multiple axes; [the bars guide](./src/docs/bars.md) for layouts and per-bar behavior; and [the interactions guide](./src/docs/interactions.md) for click, zoom, brush, or touch behavior.

## Gotchas

- Percent layouts pass 0..1 fractions to formatters. `ValueLabelContext.rawValue` holds the original value.
- Bar charts and combo axes with bars ignore `yAxis.min` and `max`; pin the primary axis `valueDomain` instead. A secondary axis with fixed meaning needs its own min and max pinned.
- Memoize `Series[]`: a new reference recomputes scales and repaints the canvas.
- `theme.skipDraw` mounts without painting for deterministic snapshots. The canvas `data-hog-charts-paint` changes from `pending` to `done` after paint; the Storybook runner waits for pending canvases.

## Testing and library changes

Read [the testing guide](./src/docs/TESTING.md) when testing charts. `@hoggium/quill-charts/testing` supplies jsdom helpers and stable `data-attr` accessors; these selectors are a public contract.

Read [the contribution guide](./src/docs/CONTRIBUTING.md) before changing the library. Document props in JSDoc, add or update an adjacent story, and update the topic doc when behavior spans fields.

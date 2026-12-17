# Components agent reference

Read [the primitives guide](../primitives/AGENTS.md) when choosing primitives or composing their triggers. Read the component source and adjacent story in [src](./src/) for props and examples.

## Credenza

Use `Credenza` for a dialog on wide screens and a bottom drawer below 768px. The mode stays fixed while open, including its close animation, so rotation does not discard form input. Use a dialog or drawer directly when the surface must not change by viewport.

Put content in `CredenzaBody` for scrolling and side padding. Always include a `CredenzaFooter`; otherwise the body has no bottom padding. Put Cancel first and the main action last. The drawer stacks the main action on top. For an autosaving flow, use one outline Done button instead.

`disablePointerDismissal` prevents outside clicks from closing the dialog, but the drawer ignores it. Escape and the dialog close button still work. `onOpenChangeComplete` runs after the animation; use it to remove a separately mounted React root after closing.

## Composer

`ComposerInput` is an `InputGroup`, with one focus ring around its contents. Put rich editors in `ComposerContent` and give the editor its own padding and minimum height. Put a plain `InputGroupTextarea` directly in `ComposerInput` instead.

Give each `ComposerToolbar` an accessible label. Its buttons share one tab stop and arrow-key navigation. Put formatting in a top toolbar and send last in `ComposerToolbarEnd`. Render menu and popover triggers as `ToolbarButton` so they join keyboard navigation. For a split send button, give both halves the same `disabledReason`.

Use `tone="warning"` for private notes and `tone="success"` for drafts that ask before sending. The caller owns draft and send state. Use `ComposerFooter` for non-button options outside the frame.

## DataTable

Use `DataTable` for row and column data needing sorting or pagination. Use the `Table` primitive for fully custom layouts.

- Column definitions use TanStack `ColumnDef`. Put quill-specific `align`, `expand`, and `sticky` options in `meta`. Pin at most one column per side: pinned columns on the same side overlap at offset zero.
- `fullWidth` needs exactly one column with `meta: { expand: true }`. Sorting needs an accessor. For server sorting pass `sorting` and `onSortingChange`; the table preserves the supplied row order.
- Pagination is opt-in through `pageSize`. Keep it set even for short lists; changing it to `undefined` hides the pager and can prevent selecting a smaller page size. Page navigation callbacks use one-based page numbers.
- `onRowClick` ignores interactive descendants. Mark other descendants with `data-row-click-ignore` when they must not activate the row. Handle modifier clicks and `onRowAuxClick` explicitly for new-tab navigation.
- With `selectable`, pass `getRowId` so selection follows rows across sorting and pages. `rowSelectionDisabledReason` disables individual rows and excludes them from shift-click ranges.
- `viewportRef` and `viewportEndRef` support infinite loading: observe the end marker with the viewport as root.

## FilterMenu

Put a list's sorting, filters, and display choices in one dropdown beside search. Use a radio submenu for one choice, checkbox submenu for several choices from a short list, and search submenu for a long list. An empty selection means all options. Pass `defaultValue` for a radio filter, but not for a sort row. Only active filters light the trigger dot, not sorting, display choices, or search text.

For server-searched lists, use `onSearchChange`, `onScrollEnd`, and `onClose` to search, load pages, and discard them on close. Pass only the loaded options.

## Date pickers

Use `DatePicker` for a single `Date` and `DateTimePicker` for a range. Changes are staged until `onApply`. Date bounds are day-granular; time inputs have independent bounds. `weekStartsOn` changes the calendar grid, not quick-range math.

`DateTimePicker` accepts presets or `CUSTOM_RANGE`; `ranges={[]}` hides its preset column. A preset's end defaults to now unless it supplies `endSetter`. `compact` forces one calendar. When embedding in another surface, use `showHeader={false}` and remove card chrome; `showTime={false}` selects day precision.

For `DatePicker`, `showTime` sets initial precision and `showTimeToggle` controls whether the user can change it. Without time, the applied date is floored to start of day. Use `useCalendar` only for a custom calendar that the pickers cannot support.

## Metric

Import `Metric` from `@hoggium/quill-components/metric`, not the main barrel. This keeps the charts and d3 dependency out of the eager app shell.

`Metric` is content, not a surface. Wrap a sparkline metric in `Card flush`; give the card a height when using `sparklineFill` or pinning the sparkline to the bottom. `MetricSparkline` already owns its bottom-edge offset. Its parts require the root's context.

Labels are x-scale keys and must be unique. Pass raw keys such as ISO dates and format them for display, not repeated display labels. For a multi-series sparkline, pass `data` as well: headline, hover, and delta use `data`, while `series` only draws lines. Compose click handling on the card, and compose loading, footer, or title icons outside or around the metric parts.

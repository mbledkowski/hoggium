# Accounts - agent guide

Scope: `products/customer_analytics/frontend/components/Accounts/`. Accounts list and account detail only.

## What this is

Account = customer organization. The list is a Postgres-backed table over Customer analytics account models, with overview tiles, saved views, inline edits, per-row expansion, and an account detail scene.

- `Account.external_id` is the Hoggium group key (analytics identity), not a CRM/billing id. The account→group bridge lives in the backend query runner and agent mode, not the frontend. Do not expose this mechanism in user-facing copy.

## Architecture

- `AccountsTabContent` binds two keyed `dataNodeLogic` instances: `ACCOUNTS_TABLE_DATA_NODE_KEY` (row `AccountsTableQuery`) and `ACCOUNTS_METRICS_DATA_NODE_KEY` (metrics-only `AccountsTableQuery`). Keep them separate so a slow overview does not replace table rows with a loading skeleton.
- Both run through `/api/projects/:team_id/accounts_table_query/` (Postgres), not the generic query API.
- `accountsLogic` is the hub (filters, sort, role/custom-property assignment, typed list+metrics queries, in-memory working view state, saved-view URL refs, `openAccount`). It connects column-config, overview-tiles, and expansion logics.
- `accountsViewsLogic` owns saved-view lifecycle, URL refs, remembered view IDs, and browser-persisted column widths. `accountViewsLogic` (singular, account detail) is separate.
- Read code for component/logic inventories; this file keeps non-obvious rules only.

## Data and query rules

- `accountsTableQueryPlan` translates live/saved/URL state into a typed `AccountsTableQuery`. Unsupported saved columns/filters are omitted; execution does not switch engines.
- `name` (`ACCOUNTS_NAME_COLUMN`) is mandatory. Force-keep it (identity, expansion, scroll, role edits depend on it). Row identity: `id` drives expansion/scroll/role updates; `externalId` is the copyable group key.
- Custom property columns use opaque aliases (`cp_<id>`). Every label-bearing surface must resolve them through `aliasToDefinition`. Stored expressions use definition-id form. Pickers request full catalogs through `accountsColumnConfigLogic.ensureDefinitionsLoaded` once per definition type.
- Canonical and warehouse-backed property values are read-only. Workflow-backed properties stay editable, but a future workflow run overwrites a manual value.
- Ignored accounts (`ignored_at IS NOT NULL`) are excluded from list rows and overview metrics by default. A direct account route sets `includeIgnored` and `includeChurned`, so an ignored account still opens by id. `ignored_at` is selectable, but the Accounts UI does not write it.

### Assignment filter

`assignmentStatus` is the single canonical state: `all | assigned | unassigned` (default `all`).

- `all` omits the filter. `assigned` / `unassigned` emit the matching kind.
- Selecting users or "My accounts" forces `assigned`; leaving `assigned` clears the user list.
- Legacy compat: filters with no `assignmentStatus` resolve to `assigned` (old `unassigned: true` -> `unassigned`). Never broaden legacy state to `all`. New saved views always store `assignmentStatus`. Fresh defaults use `all`.
- "My accounts" resolves to the current user's explicit ID before list and metrics queries are built, so shared URLs stay viewer-independent.

### Search

- Matches account name and external ID as substrings. A complete email also matches `known_emails`.
- For staff in `CUSTOMER_ANALYTICS_CSP` orgs, exact email search resolves active US org memberships by indexed Postgres email lookup, then falls back to the `eu_org_members` warehouse view (prod-only) when US has no match. Org IDs join `Account.external_id`.
- Member lookup is gated on a valid complete email. Name, ID, partial-email, and bare-domain searches must not issue member or warehouse queries.
- A complete address domain matches `email_domains`. Other hostname-only text (after `parse_company_domain` strips URL/`www.`/leading `@`) matches `email_domains` and `website_domain` as a substring.
- Predicate: `backend/logic/account_filters.py` (`account_search_q`). Member lookup: `backend/logic/account_member_search.py`. List query, account search endpoint, and agent entity search share both paths.

### Sorting

- `toggleSort` cycles `asc -> desc -> off`. `listDataCompleteness` is `unknown | complete | paginated`.
- `unknown` must not be treated as client-sortable; the first response establishes completeness.
- `complete` (one page): client-side reorder via `sortedRowsTransformer` wrapping `sortAccountRows` (reads through `accountsTableCell`, stable, empties sink to bottom in both directions). Keep the query sort that produced the completed response to avoid a refetch; clearing sort issues an unsorted query.
- `paginated`: server-side sort stays in the query. Reaching the final page does not reset rows to page one.
- Completeness is keyed by the filter set. A filter change returns to `unknown`. Request IDs prevent stale responses from changing newer state.
- Removing the current or pinned server-sorted column drops that sort (`clearSortIfColumnRemoved`).

## Deep links

Build URLs with canonical helpers, never by hand.

- Frontend: `urls.customerAnalyticsAccount(accountId, tab?)`.
- Backend: `build_account_deeplink(account_id, tab=None)` in `backend/account_urls.py` (single Python source of truth).
- `openAccount` reveals/expands/scrolls within the current list (Max contextual tool). It is not URL-driven.
- Notification `source_url` is project-relative. `sidePanelNotificationsLogic.tsx` has no `customer_analytics` entry in `SOURCE_TYPE_TO_PATH`, so the precise deep-link wins.

## Saved views and working state

- Saved views are `ColumnConfiguration` rows under `context_key = 'customer_analytics_accounts_columns'` (`ACCOUNTS_COLUMN_CONFIG_KEY`). `accountsViewsLogic` owns lifecycle. `accountsViewState.ts` maps UI state <-> payload.
- `?view=<id>` identifies a saved view and takes precedence over remembered selection and legacy `#view` snapshot. Fresh opens load the current saved definition, not sender's unsaved changes.
- New links never serialize filters/columns/sort/tiles. Existing snapshot links remain readable.
- Unsaved changes stay in project-and-user-scoped memory only while editing the list or using its account-detail Back link. Normal navigation discards them and reloads the saved definition. Do not store working snapshots in localStorage/sessionStorage.
- Column widths are an independent browser preference.
- Overview tiles: the saved view's `properties.tiles` owns configuration. Legacy localStorage tiles are read-only on mount and emit the `OverviewTilesLocalStorageRead` tombstone; never write localStorage.

## Account detail scene

- Route: `/customer_analytics/accounts/:accountId/:tab`. Bare path uses the saved default tab or first available system tab. An unavailable system tab falls back the same way. A direct link to a hidden tab remains available.
- Tab changes preserve URL search/hash and capture `TabViewed`; URL restoration does not.
- The keyed scene logic loads the account on mount, including direct navigation between account routes. `AccountDetailNavigation` mounts only the active tab.
- Presence is best effort: account-scoped, human-only, Redis-backed, separate from account loading. Heartbeat on mount/resume then every 30s; roster/profile TTL 90s. No heartbeat analytics. Do not pass email to avatar components.

### Account view widgets

Account view widgets follow the composition pattern.
A view is an ordered list of independent widgets, and shared code knows a widget only through its entry in the `ACCOUNT_VIEW_COMPONENTS` registry (`accountViewComponents.tsx`).
Before you add or change a widget, read the [creating-customer-analytics-account-widgets](../../../../../.agents/skills/creating-customer-analytics-account-widgets/SKILL.md) skill.

- A registry entry is the whole contract: `kind`, `tagName`, `label`, `Component` (`AccountViewWidgetProps`). Optional fields: `featureFlag`, `systemTabId`, `ConfigEditor`, `configEditorWidth`, `getConfigError`, `onConfigSaved`, `tileInsetClassName`, `tileContentClassName`, `canDuplicate`, `showHeaderEdit`, `remountOnConfigReload`.
- Shared code never branches on a `kind`. `AccountViewComponent`, `AccountViewTile`, `AccountViewTileEditorModal`, `accountViewsLogic`, and `validate_account_view_content` read the entry. Add an optional entry field when a widget needs something others do not.
- A widget owns its data, logic, and config shape. It reads `initialConfig` once, reports changes through `onConfigChange`, and keys logic by account and `instanceId`.
- A widget does not inherit from another widget. `AccountViewTile` supplies the shared card, title, and menu.
- The backend mirrors the registry by `tagName`. `ACCOUNT_VIEW_COMPONENT_LABELS` in `backend/logic/account_views.py` lists every `tagName`; `ACCOUNT_VIEW_CONFIG_VALIDATORS` maps a `tagName` to its config validator.
- `listAvailableAccountSystemTabs` selects only entries with a `systemTabId`, so widget-only entries cannot become standalone tabs.
- Account views store a reusable Markdown document, not an account ID. The account scene supplies the current account ID at render time. Each tile keeps a stable `nodeId`.
- SQL tiles (`CUSTOMER_ANALYTICS_ACCOUNT_SQL_QUERY_TILE`): saved query must contain a bare `{account_external_id}` placeholder at least once (not inside comments/string literals). Dotted `{account.external_id}` does not resolve. Table functions and query tags are rejected. The check is not an access boundary; queries run with the viewer's normal SQL access. Saved results/expanded values/chart tooltips must not create interactive renderers (`QueryContext.dataTableRenderPlainText`).

## Max / agent integration

- `open_account` surfaces an account in the current list (registered regardless of agent mode).
- `ACCOUNT_AGENT_GUIDANCE` must stay a build-time string. Never interpolate account name, note, or property value into it. Every tool it names must be enabled in `products/customer_analytics/mcp/tools.yaml`. `accountAgentContext.test.ts` checks names against generated tool definitions.
- The dismiss group is per account.
- `parseAccountAgentWrite` maps a successful live tool call to the changed account; `customerAnalyticsAccountSceneLogic.refreshAfterAgentWrite` reloads only when that account is open. Add a new write tool to `ACCOUNT_AGENT_WRITE_TOOLS_BY_NAME` with the name of its account ID parameter.

## Backend touchpoints

- `products/customer_analytics/backend/models` - `Account` (`external_id` = group key).
- `products/customer_analytics/backend/presentation/views/accounts_table_query.py` - `AccountsTableQuery` endpoint (rejects other query kinds).
- `products/customer_analytics/backend/hogql_queries/accounts_table_query_runner.py` - Postgres-only typed list/metrics runner.
- `products/customer_analytics/backend/hogql_queries/accounts_query_runner.py` - legacy generic runner for consumers outside the Accounts list.
- `products/customer_analytics/backend/account_urls.py` - canonical deep-link builder.
- `products/customer_analytics/backend/logic/account_filters.py` and `account_member_search.py` - search predicate and staff member lookup.

## Conventions

- Kea, not hooks. Components are thin views. The only DOM concession is the `data-account-id` anchor for scroll. Put cleanup in `cache.disposables`.
- Guard mutations against double-submission (disable control while saving).
- Capture exceptions with `posthog.captureException(error, { scope: '...' })` and show a `lemonToast`.
- Presence is best effort and must not affect account loading.
- Logics have `*.test.ts` siblings; `AccountsTab.stories.tsx` covers the rendered table.

## Analytics events

- Reference event names through `AccountsEvents` in `constants.ts`. Never pass a raw string to `posthog.capture()`.
- Naming: `customer analytics accounts <verb> <object>` (lowercase, spaces). Property keys are `snake_case`.
- Fire events in kea logic listeners. Fire from a component only when no action exists.
- Filters use a dedicated `reportFilterChange` action. Raw filter setters also run on URL sync and cross-filter cascades, so capturing in their listeners creates phantom events.
- Capture debounced/effective actions (for example post-debounce search), not per keystroke.
- PII: log internal team members by `user_id` only. Never log raw search text, link URLs, notebook titles, account ids where the existing event avoids them, or emails.
- Account detail view events use singular `accountViewsLogic`; Accounts list view events use plural `accountsViewsLogic`.
- When you add or change an event, update `AccountsEvents` and the matching capture in code. Generated event/type definitions and constants are the source of truth.

## Devbox setup (real data)

```bash
python manage.py sync_feature_flags
python manage.py seed_customer_analytics_accounts --team-id <team_id>
# restart backend so local flag evaluation reloads
```

`sync_feature_flags` creates local flags from `frontend/src/lib/constants.tsx` (including `customer-analytics-roadmap`). `sync_feature_flags_from_api` alone does not. Configure group analytics at index 0 before seeding.

## Related docs

- [Accounts table](../../../../../docs/internal/customer-analytics/accounts-table.md)
- [Account sidebar properties](../../../../../docs/internal/customer-analytics/account-sidebar.md)

# Hoggium Admin console

Staff back office at `/admin/console/`. It replaces custom Django admin views/templates for staff workflows. Semgrep rules in `.semgrep/rules/devex/no-new-custom-admin-views.yaml` and `no-new-custom-admin-templates.yaml` block new ones. The Django admin stays for plain CRUD on models, with the Python tweaks allowed by the "Django admin" section of [`.agents/architecture.md`](../../../.agents/architecture.md).

Before adding/changing a panel, operation or tool, invoke `/extending-the-admin-console`.

## Invariants

- Every console route sits under `/admin/` and is wrapped in `admin.site.admin_view` (`AdminOAuth2Middleware` step-up + staff/CSRF check). No console auth of its own.
- Only console code imports `posthog.admin.console` (shell, mount code, each product's `backend/console.py`, their tests). A product Django admin may import `MovedToConsole` from `moved.py`. `admin-console-consumers` blocks other importers.
- Staff operations never go through DRF, MCP, or API keys (keys/MCP tokens skip admin step-up). An operation is a Python callable run by a console view.
- A panel returns data, not markup. Subclass `Panel` and return `Fact`/`Operation` objects. No templates, `format_html`, or `mark_safe`.
- Only the shell writes templates (`posthog/templates/admin_console/`), using quill `quill-*` classes/Tailwind and quill-emitted markup/`data-*` attributes.
- A destructive operation sets `danger=True`, has a form with a `reason` field, and sets `undo_hint`. `Operation` refuses otherwise. Console logs reason and shows undo hint.
- An operation for selected staff sets `gate`. Use `Gate.owner()` (lets in `owner.staff_group` members). `Gate.owner()` under an `Owner` without `staff_group` raises at render/run time. Use `Gate.group(name)` only for another team's group or a reviewed `Gate`. Never gate on Django model permissions (`is_superuser` mirrors `is_staff`). Console shows gated ops disabled and refuses with 403.
- Links between records come from `RecordType.relations()` in `records.py` (shell shows first rows and lists all at `<record>/<pk>/related/<key>/`). A fact naming one other record uses `record_fact(label, obj)`. A relation names its way back in `inverse`; `TestAdminConsoleRelations` checks it.
- Contract checks itself: registry refuses bad keys/blank titles/unknown tool groups; `Fact` refuses markup; `Page` refuses unknown blocks/wrong-width rows. Fix the contribution, do not loosen the check.

## Add a panel

1. In `products/<product>/backend/console.py`, subclass `Panel`, decorate with `@console.register_panel`. Set `record` to a key from `RECORD_TYPES` in `records.py` (`team`, `organization`, `deletion-request`). Import only your product's `facade/`, its own `presentation/`, and `posthog.admin.console` (hoglint zones `console.py` as presentation). Reference: `products/workflows/backend/console.py`.
2. Set `owner = Owner(name=..., crest=...)` (`crest` is team slug). Define each `Owner` once and import it. `owner = None` only when no team owns the data (no badge; `Gate.owner()` raises). Add `staff_group` when gating with `Gate.owner()`; `migrate`/`ensure_migration_defaults` create it on dev/test/hobby, production creates it in Django admin. Local `migrate` and `manage.py check --database default` warn when missing.
3. Return an `Operation` per action. Inputs go in a Django `forms.Form` (`form_class`); console renders/validates it. `handler(request, obj, form)` returns `None` when done and is a service function behind the facade. Only the shell bridges to a `ModelAdmin` via `AdminViewBridge(Model, SomeAdmin.view_method)` while logic still lives there (bridged view must POST and redirect; replace later with a service function). The one most-used action sets `header=True`.
4. An operation that hands a file to another tool (opened in a new tab) sets `handoff=Handoff(url=..., tool=...)` and returns the file as `HttpResponse`. `console.js` posts the file only to the tab it opened; the tool must accept only from Hoggium origins and set `window.opener = null` on receipt. Reference: `products/agent_transcripts/backend/console.py`.
5. Run `pnpm --filter=@hoggium/frontend build:admin-console` when you change a template or console stylesheet. `posthog/test/repo_invariants/test_admin_console_assets.py` fails when a template class or linked asset is missing from build output.

## Add a tool

A tool is a page not about one record (for example a cross-project report).

1. In `products/<product>/backend/console.py`, subclass `ConsoleTool`, decorate with `@console.register_tool`. Set `key`, `title`, `owner`, `group` (navigation heading). Reference: `posthog/admin/console/events_retention_tool.py`. A tool about one record sets `subject` to a `RECORD_TYPES` key (served at `<record>/<pk>/tools/<key>/`, reads with `subject_of(request)`, links via `url_for(obj)`, breadcrumb runs through record). Reference: `posthog/admin/console/remote_config_tool.py`. For a page inside a record, override `place(request)` with `ToolPlace.under(record_type, pk, steps)` from a facade DTO; load DTO with `once_per_request` so `place` and `page` share one lookup. Reference: `products/data_modeling/backend/console.py`.
2. `page(request)` returns a `Page` of blocks (`Notice`, `Stats`, `Table` with `Row`/`GroupRow`, `Paging`, `Output`, `Links`, `Filters`, `Live`). Read-only; console serves GET/HEAD only. Inputs that choose what to show go in `Filters` (GET submit). Page with `paginate` (queryset/sequence) or `paginate_facade` (facade paging with `posthog.paging`); never build `Paging` by hand. Add a missing block type to `tools.py` and `_block.html` in the shell, not in the product.
3. A non-record action returns a `ToolOperation` from `operations(request)`: `handler(request, form)` returns `None` (back to tool) or a `Page` shown once as result (console redirects so reload does not rerun). Reference: `products/cohorts/backend/console.py`.
4. A one-time copyable credential goes in a `Secret` block on a result `Page` (tool or record op). Console keeps result for one read; value never reaches audit log, confirm token, URL, or message. Tool page/preview refuses it. Reference: `products/managed_warehouse/backend/console.py`.
5. A multi-record operation sets `preview`. Console shows preview `Page` and confirm; confirm runs the exact previewed input from a signed token. Handler still re-checks current state. Token is readable, so preview forms hold no secrets. Reference: `posthog/admin/console/organization_tools.py`.
6. A block that follows running work is a `Live` block. Return it from `live(request, key)` and embed same call in `page`. Keep `refresh_seconds` set while running and `None` when done. Reference: `posthog/admin/console/health_checks_tool.py`.
7. A file to save is a `Download` from `download(request, key)` (GET-only, `/admin/console/tools/<tool>/download/<key>/`). Operation forms may take `forms.FileField`; preview keeps file for confirm. Reference: `posthog/admin/console/recording_deletion_tools.py`.
8. When a tool replaces a Django admin page, declare old path in the same `console.py` with `console.register_moved_page(old_path=..., title=..., url=...)`. Move every caller that reverses the old URL name first.
9. An existing React-app staff page moves in as is: `app_page(request)` returns the product view; console serves it at the tool URL instead of blocks. HTML goes through `admit_admin_bundle` and URL goes into `ADMIN_BUNDLE_PATHS` in `posthog/csp_middleware.py` (team-security reviewed). New pages use blocks. Reference: `products/tasks/backend/console.py`.

## Move a Django admin action

Replace the old button with `MovedToConsole.action(record, obj, panel_key, label)` from `moved.py`. When a record action view is deleted, declare its old path in `console.py` with `console.register_moved_action(old_path=..., record=..., target=...)`. A form target needs `operation_keys` on its panel listing every key the panel can offer. An old path without the record `<pk>` passes a `resolver` returning `MovedRecord`. `urls.py` builds old routes from the registry; never edit a shell file for a move.

## Shell modules and tests

- `discover()` imports every shell module ending in `_panels`, `_tool` or `_tools`. A core panel sets `order` below 100 so core panels lead.
- Product console tests live in `products/<product>/backend/tests/test_console.py`. `posthog/admin/test_admin_console.py` holds shell tests and checks every registered panel and moved URL from the registry. A move with a `resolver` is tested in the product test.

## Read when needed

- `frontend/src/design.md` before changing a template.
- `packages/quill/packages/primitives/AGENTS.md` before adding a quill class to a template.

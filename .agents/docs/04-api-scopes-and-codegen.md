# API, scopes, and code generation

This document describes API routing, viewsets, scopes and generated types.
Read [../architecture.md](../architecture.md) for binding rules.
Read [03-products-and-isolation.md](03-products-and-isolation.md) for product boundaries.

## Routing layers

API routing has four layers.

| Layer      | File                                                           | Role                                                                |
| ---------- | -------------------------------------------------------------- | ------------------------------------------------------------------- |
| Registry   | [posthog/api/routing.py](../../posthog/api/routing.py)         | `RouterRegistry`, `DefaultRouterPlusPlus`, `TeamAndOrgViewSetMixin` |
| Aggregator | [posthog/api/rest_router.py](../../posthog/api/rest_router.py) | Builds core routers, auto-discovers products                        |
| Lazy shim  | [posthog/api/**init**.py](../../posthog/api/__init__.py)       | `__getattr__` over `rest_router`                                    |
| URL conf   | [posthog/urls.py](../../posthog/urls.py)                       | Mounts router urls and product plain routes                         |

Keep [posthog/api/**init**.py](../../posthog/api/__init__.py) lazy.
Do not import `rest_router` eagerly.
Eager import makes `django.setup()` expensive in every process.

## RouterRegistry

`RouterRegistry` is in [posthog/api/routing.py](../../posthog/api/routing.py).
It holds named handles onto shared routers.

| Handle          | Meaning                                   |
| --------------- | ----------------------------------------- |
| `root`          | Top-level `/api/` routes                  |
| `projects`      | Routes nested under a project (`team_id`) |
| `organizations` | Routes nested under an organization       |

The aggregator builds the handles.

```python
# posthog/api/rest_router.py (shape)
router = DefaultRouterPlusPlus()
routers = RouterRegistry()
routers.set_root(router)
projects_router = routers.add("projects", router.register(...))
organizations_router = routers.add("organizations", ...)
```

Products cannot add parents.
`RouterRegistry.add()` rejects callers whose module starts with `products.`.
Internal method: `_reject_product_caller`.
Unknown handle names raise `KeyError` in `get(name)`.

Products register only on the three core parents.

```python
def register_routes(routers):
    routers.projects.register(r"my_thing", MyThingViewSet, "project_my_thing", ["team_id"])
    routers.organizations.register(...)
    routers.root.register(...)
```

## DefaultRouterPlusPlus

`DefaultRouterPlusPlus` extends DRF `DefaultRouter`.
It adds optional trailing slash handling.
It adds nested registration via `NestedRegistryItem`.

## Auto-discovery

`rest_router.py` auto-discovers product routes.
It calls `load_product_modules("routes")`.
For each module it calls `register_routes(routers)`.

```python
for _routes_module in load_product_modules("routes"):
    _register_routes(routers)
```

A product needs no edit in core once it is in `PRODUCTS_APPS`.
Core finds `products/<name>/backend/routes.py` by convention.

`posthog/urls.py` mounts the DRF router at `api/`.
Core paths and `include(...)` mounts come first.
The router mounts at `path("api/", include(router.urls))`.

## Plain Django routes

Some routes need no DRF router.
Examples: inbound webhook endpoints.
Declare them in the same `routes.py`.

| Attribute             | Mount point           |
| --------------------- | --------------------- |
| `api_urlpatterns`     | `api/<product>/`      |
| `webhook_urlpatterns` | `webhooks/<product>/` |

`ProductRootRoutes.collect()` in [posthog/product_urls.py](../../posthog/product_urls.py) collects them.
Core mounts them in one slot in [posthog/urls.py](../../posthog/urls.py).
Routes in each list are relative to that mount.

## Request lifecycle

An HTTP API request flows in this order.

1. Middleware chain in [posthog/settings/web.py](../../posthog/settings/web.py).
2. URL resolution in [posthog/urls.py](../../posthog/urls.py).
3. DRF dispatch through `TeamAndOrgViewSetMixin.dispatch()`.
4. `initial()` runs auth, permissions, throttles and scope checks.
5. `initial()` sets the fail-closed team via `set_current_team_id(...)`.
6. `dispatch()` resets the team in `finally`.
7. Handler runs: `list`, `create`, `retrieve` or a custom action.
8. Handler calls serializer, then facade or logic, then models or HogQL.

`dispatch()` is in [posthog/api/routing.py](../../posthog/api/routing.py).
`initial()` also records request-scope shadow data.
`initial()` parses path parameters through `_parse_path_parameters`.

## TeamAndOrgViewSetMixin contract

Almost every viewset inherits `TeamAndOrgViewSetMixin` first.

```python
class MyViewSet(TeamAndOrgViewSetMixin, viewsets.ModelViewSet):
    ...
```

`__init_subclass__` raises if a subclass overrides these methods.

| Do not override      | Use instead                                       |
| -------------------- | ------------------------------------------------- |
| `get_queryset`       | `safely_get_queryset`                             |
| `get_object`         | `safely_get_object` or `read_object`              |
| `get_permissions`    | `dangerously_get_permissions` (internal use only) |
| `get_authenticators` | — (do not change)                                 |

The mixin enforces team scoping, scope checks and permission chains.
Bypassing it breaks tenant isolation.
Read [posthog/models/scoping/README.md](../../posthog/models/scoping/README.md) for the scoping layer.

## Viewset knobs

Set these class attributes on a viewset.

| Knob                                   | Type                                            | Meaning                                        |
| -------------------------------------- | ----------------------------------------------- | ---------------------------------------------- |
| `scope_object`                         | `APIScopeObjectOrNotSupported \| None`          | Scope object that gates this viewset.          |
| `required_scopes`                      | `list[str] \| None`                             | Scopes a caller needs.                         |
| `path_parameters`                      | `dict[str, PathParameterType \| PathParameter]` | Path params such as `team_id` or `project_id`. |
| `sharing_enabled_actions`              | list                                            | Actions that allow sharing tokens.             |
| `filter_rewrite_rules`                 | list                                            | Filter rewrites for list endpoints.            |
| `param_derived_from_user_current_team` | `Literal["team_id", "project_id"] \| None`      | Team source derivation.                        |
| `team_from_project_secret_api_key`     | bool                                            | Allow PSAK team resolution.                    |
| `accepts_project_token`                | bool                                            | Accept project tokens.                         |
| `records_have_object_access_rules`     | bool                                            | Object-level access rules apply.               |

## Default permission chain

`get_permissions()` in [posthog/api/routing.py](../../posthog/api/routing.py) builds this chain in order.

1. `IsAuthenticated`
2. `APIScopePermission`
3. `AccessControlPermission`
4. `TeamMemberAccessPermission` (team or project views)
5. `OrganizationMemberPermissions` (organization views)
6. `VerifiedDomainEnforcementPermission`
7. `TwoFactorEnforcementPermission`
8. `MCPAccessPermission`
9. `ActiveOrganizationPermission`
10. `IPRestrictionsPermission`

Sharing tokens and internal API auth use narrowed chains.
Do not rebuild this chain in a subclass.

## Serializer rules

Serializers are the source of truth.
Frontend TypeScript types and MCP schemas derive from them.

Rules:

- Every field needs `help_text`.
- Prefer `@validated_request` from [posthog/api/mixins.py](../../posthog/api/mixins.py).
- Otherwise use `@extend_schema` from drf-spectacular.
- A plain `ViewSet` method that validates manually needs `@extend_schema(request=YourSerializer)`.
- Without the schema decorator, drf-spectacular cannot discover the request body.
- Generated code then gets an empty schema.

Helper modules in [posthog/api/](../../posthog/api/): `routing.py`, `mixins.py`, `shared.py`, `pagination.py`, `fields.py`, `ordering.py`, `filterset_helpers.py`, `openapi_parameters.py`, `scope_resolution.py`, `request_scope.py`, `query_access_check.py`, `forbid_destroy_model.py`.

## Scopes package

Package: [posthog/scopes/](../../posthog/scopes/).

| Module                      | Role                                                     |
| --------------------------- | -------------------------------------------------------- |
| `catalog.py`                | `APIScopeObject` Literal. Single source for scope names. |
| `exposure.py`               | Internal, hidden, grantable and picker sets.             |
| `oauth.py`                  | OAuth scope projection data.                             |
| `checks.py`                 | Scope check helpers.                                     |
| `ceilings.py`               | Scope ceilings.                                          |
| `project_secret_api_key.py` | PSAK scope rules.                                        |

`catalog.py` is the single source for scope names.
Do not hard-code scope strings in viewsets.
Reference the `APIScopeObject` name.

### Exposure

`exposure.py` decides where a scope object appears.

| Set       | Meaning                                |
| --------- | -------------------------------------- |
| Internal  | Not user-grantable. Platform use only. |
| Hidden    | Not shown in pickers.                  |
| Grantable | Users can grant it.                    |
| Picker    | Shown in scope pickers.                |

Decide exposure at creation time.
An internal object needs a reason.
A privileged object needs a ceiling.

### ScopeDoc

Every scope object needs documentation.
Add a `ScopeDoc` in one of these places.

- The owning product: `products/<name>/backend/scopes.py`.
- Core: [posthog/scope_docs.py](../../posthog/scope_docs.py).

`ScopeDoc` requires: `object`, `name`, `plural`, `actions`.
Actions come from `API_SCOPE_ACTIONS`.
Omit the doc only when the object is omitted from pickers.

Test `posthog/test/repo_invariants/test_scope_docs.py` enforces this.
It fails when a scope object has no doc.

### Ceilings and PSAK

`ceilings.py` caps what a token can grant.
`project_secret_api_key.py` governs `phs_` tokens.
PSAK tokens are project-scoped and user-less.
Read the skill `adding-project-secret-api-key-auth` before PSAK work.

### Projection

Frontend and MCP OAuth lists derive from the catalog.
Projection module: [posthog/scopes_projection.py](../../posthog/scopes_projection.py).
Regenerate with `hogli build:projections`.
Never hand-edit projected lists.
Test `test_generated_files_are_registered.py` catches unregistered outputs.

## OpenAPI code generation

Pipeline: `hogli build:openapi`.
Implementation: [tools/hogli-commands/hogli_commands/build.py](../../tools/hogli-commands/hogli_commands/build.py).
Generators: drf-spectacular plus Orval.

Outputs:

| Output        | Path                                     |
| ------------- | ---------------------------------------- |
| Core types    | `frontend/src/generated/core/`           |
| Product types | `products/<name>/frontend/generated/`    |
| Files         | `api.schemas.ts`, `api.ts`, `api.zod.ts` |

Rules:

- Never hand-edit generated files.
- Change the serializer, then regenerate.
- A value list the frontend needs comes from a typed serializer field.
- The command needs a running dev stack.
- Start services first.

```bash
hogli up -d
hogli build:openapi
```

Trigger globs for `build:openapi` include: `posthog/api/*.py`, `posthog/scopes/*.py`, `products/*/backend/presentation/*.py`, `products/*/backend/widget_specs/*.py`, `products/*/mcp/*.yaml`, `services/mcp/definitions/*`, `.oxfmtrc.json`, `.oxlintrc.json`.

## MCP generation

MCP tools derive from the same OpenAPI spec.
MCP UI apps live in `products/*/mcp/tools.yaml` under `ui_apps`.

| Location                            | Role                                         |
| ----------------------------------- | -------------------------------------------- |
| `products/<name>/mcp/tools.yaml`    | Product MCP tool definitions.                |
| `products/<name>/mcp/instructions/` | Product sections of MCP server instructions. |
| `services/mcp/`                     | MCP server, definitions and codegen.         |
| `services/mcp/definitions/`         | Shared tool definitions.                     |

Hand-written tool hooks stay in `services/mcp/src/tools/`.
`tools.yaml` resolves `hooks:` paths there.

Skills:

| Skill                      | Use it when                                      |
| -------------------------- | ------------------------------------------------ |
| `implementing-mcp-tools`   | Adding or updating MCP tools from API endpoints. |
| `implementing-mcp-ui-apps` | Adding MCP UI apps in `products/*/mcp/apps/`.    |
| `adding-api-scopes`        | Adding a scope object.                           |

## Recipe: add an endpoint end to end

Product endpoint:

1. Put the serializer in `products/<p>/backend/presentation/serializers.py`.
2. Add `help_text` to every field.
3. Put the viewset in `products/<p>/backend/presentation/views.py`.
4. Inherit `TeamAndOrgViewSetMixin` first.
5. Set `scope_object`, `required_scopes`, `path_parameters`.
6. Use `safely_get_queryset` and `read_object`.
7. Never override `get_queryset`, `get_object`, `get_permissions`, `get_authenticators`.
8. Put business logic behind `facade/api.py`.
9. Register in `products/<p>/backend/routes.py` with `register_routes(routers)`.
10. Add `@validated_request` or `@extend_schema` on actions.
11. Add a `ScopeDoc` if the endpoint needs a new scope object.
12. Run `hogli build:openapi` and commit the generated types.
13. Run `hogli build:projections` if scopes changed.
14. Add MCP entries in `products/<p>/mcp/tools.yaml` if the endpoint needs MCP exposure.
15. Run `hogli build:openapi` again if `tools.yaml` changed.

Core endpoint:

1. Put the viewset in `posthog/api/`.
2. Register it in `posthog/api/rest_router.py` on `projects_router`, `organizations_router` or root `router`.
3. Follow the same serializer and scope rules as product endpoints.

Plain Django path (no router):

1. Add `api_urlpatterns` or `webhook_urlpatterns` to `products/<p>/backend/routes.py`.
2. Keep routes relative to the mount point.
3. Add auth and team scoping in the view itself; no mixin applies.

## Recipe: add a scope object

1. Add the object name to `APIScopeObject` in [posthog/scopes/catalog.py](../../posthog/scopes/catalog.py).
2. Decide exposure in [posthog/scopes/exposure.py](../../posthog/scopes/exposure.py): internal, hidden, grantable, picker.
3. Set ceilings in [posthog/scopes/ceilings.py](../../posthog/scopes/ceilings.py) if the object is privileged.
4. Add a `ScopeDoc` in `products/<name>/backend/scopes.py` or [posthog/scope_docs.py](../../posthog/scope_docs.py).
5. Give the doc an `object`, `name`, `plural` and `actions` from `API_SCOPE_ACTIONS`.
6. Set `scope_object` and `required_scopes` on the viewset.
7. Run `hogli build:projections` and commit the result.
8. Run `hogli build:openapi` and commit the generated types.
9. Run `pytest posthog/test/repo_invariants/test_scope_docs.py`.
10. Run `pytest posthog/test/repo_invariants/test_generated_files_are_registered.py`.

## Pitfalls

| Pitfall                                    | Fix                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------- |
| Overriding `get_queryset` in a subclass    | Use `safely_get_queryset`.                                                      |
| Adding a router parent from a product      | Register on `routers.projects`, `routers.organizations` or `routers.root` only. |
| Serializer field without `help_text`       | Add `help_text`; generated types need it.                                       |
| Action without schema decorator            | Add `@validated_request` or `@extend_schema(request=...)`.                      |
| Hand-editing `api.ts` or scope projections | Change the source and run `hogli build:openapi` or `hogli build:projections`.   |
| New scope without `ScopeDoc`               | Add the doc; `test_scope_docs.py` fails otherwise.                              |
| Hard-coded scope string                    | Reference the `APIScopeObject` name from `catalog.py`.                          |
| Eager import of `rest_router`              | Keep [posthog/api/**init**.py](../../posthog/api/__init__.py) lazy.             |

## Verify

```bash
hogli build:openapi
hogli build:projections --check
pytest posthog/test/repo_invariants/test_scope_docs.py
pytest posthog/test/repo_invariants/test_generated_files_are_registered.py
python manage.py check
```

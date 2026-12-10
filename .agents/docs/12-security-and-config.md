# Security and configuration

This file is a map for security and config work in this fork.
Authority: [../../.agents/security.md](../../.agents/security.md) (enforced by rules in [../../.semgrep/rules/security/](../../.semgrep/rules/security/)).
Run local security checks with:

```sh
semgrep --config .semgrep/rules/security/ .
```

Do not duplicate `.agents/security.md`. Use it for full rules and examples.

## Configuration and secrets

| Rule                                                                                                               | Enforcement / source                                                      | Notes                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config comes from env vars in `posthog/settings/`, sourced from secret store/charts at deploy time.                | [review] + [../../.agents/architecture.md](../../.agents/architecture.md) | Settings modules live under [`../../posthog/settings/`](../../posthog/settings/).                                                                                                                                       |
| Never add keys to `posthog/settings/dynamic_settings.py`.                                                          | `[lint: no-new-instance-settings]`                                        | Dynamic settings are plain-text Postgres rows editable by staff and can override env vars. Use env var or feature flag. See [`../../posthog/settings/dynamic_settings.py`](../../posthog/settings/dynamic_settings.py). |
| Secrets live in `.env.local` with `op://` references (1Password) or deployment secret store. Never commit secrets. | [review], [../../AGENTS.md](../../AGENTS.md) public-repo rule             | `SECRET_KEY` guard exists in settings; local/test fallbacks are explicit.                                                                                                                                               |
| Each encryption/signing purpose gets its own key.                                                                  | [review], security.md "Secrets & key management"                          | Do not extend `SECRET_KEY` to new purposes. Do not extend `INTERNAL_API_SECRET` to new service-to-service calls.                                                                                                        |
| `ENCRYPTION_SALT_KEYS` is only for Django encrypted model fields.                                                  | [review], security.md                                                     | New purpose uses its own `<PURPOSE>_ENCRYPTION_KEYS` / `<PURPOSE>_SIGNING_KEYS`. Support rotation (`new,old`) and fail closed in prod.                                                                                  |
| `SECRET_KEY` is frozen/load-bearing.                                                                               | [review], security.md                                                     | Existing defaults to `SECRET_KEY` are migration debt; do not copy for new keys.                                                                                                                                         |

## Authentication and authorization surface

| Surface                                | Where                                                                                                                                        | Notes                                                                                                                                                                                                            |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request auth and CSRF/key middleware   | [`../../posthog/middleware.py`](../../posthog/middleware.py), [`../../posthog/api/__init__.py`](../../posthog/api/__init__.py)               | CSRF-or-EXKey model and API bootstrap are in [02-backend-core.md](02-backend-core.md).                                                                                                                           |
| Scopes (personal API keys, OAuth, MCP) | `posthog/scopes.py`, API viewset `required_scopes`                                                                                           | Use `/adding-api-scopes` before adding/renaming scopes or exposing endpoints to tokens/MCP. Detail: [04-api-scopes-and-codegen.md](04-api-scopes-and-codegen.md).                                                |
| Project secret API keys (PSAK, `phs_`) | [`../../posthog/models/personal_api_key.py`](../../posthog/models/personal_api_key.py), auth classes                                         | Use `/adding-project-secret-api-key-auth` for PSAK-gated endpoints, allowed scopes, synthetic `ProjectSecretAPIKeyUser`, and PSAK-aware throttles.                                                               |
| Sensitive-action re-auth               | [`../../posthog/permissions.py`](../../posthog/permissions.py) (`TimeSensitiveActionPermission`), frontend `TimeSensitiveAuthenticationArea` | Use `/gating-sensitive-actions`. Reads stay open; sensitive writes require fresh session. Backend enforces gate; frontend retries after re-auth modal. Organization settings are the navigation-gated exception. |
| Leaked key detection                   | security/auth code paths that recognize key shapes                                                                                           | Hoggium may still recognize PostHog Cloud key formats for leaked-key detection; do not treat that as a Cloud dependency.                                                                                         |

## Injection and data-access rules

- SQL: never interpolate user-controlled values into SQL strings. Use parameterized values. Use ORM metadata for trusted identifiers; use `escape_clickhouse_identifier()` for ClickHouse identifiers.
  Enforced by semgrep rule `sql-injection-taint` (see security.md).
- HogQL: never interpolate user data into HogQL template strings. Pass user data as `ast.Constant` placeholders; parse whole user expressions only when that is the intended contract.
  Enforced by semgrep rule `hogql-no-fstring`.
- ORM: never interpolate user input into ORM filter keys (`__` traversal risk). Use allowlists for dynamic field names.
- Pickle/deserialization: do not add new pickle use; JSON or schema-validated models only.
- IDOR/tenant scoping: every tenant model needs `team_id`; scope querysets by team/org; reads and writes are separate checks.
  Detail: [02-backend-core.md](02-backend-core.md).

## Outbound egress

All outbound third-party HTTP calls that need shared budget or telemetry go through [`../../posthog/egress/`](../../posthog/egress/).

| Rule                                                                                                                                     | Enforcement / source                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Python `requests` calls to GitHub/Slack under `common/`, `ee/`, `posthog/`, `products/` use egress.                                      | `[lint: github-api-calls-go-through-egress, slack-api-calls-go-through-egress]`           |
| Other GitHub/Slack call shapes (URL vars, `requests.Session`, `httpx`, `aiohttp`, `urllib.request`, aliased SDK client) also use egress. | `[lint: github-api-calls-go-through-egress-wide, slack-api-calls-go-through-egress-wide]` |
| New third-party domain that needs rate limiting/telemetry gets a domain package under `posthog/egress/`.                                 | [review] + `/routing-outbound-api-calls`                                                  |

Use `/routing-outbound-api-calls` before adding/changing outbound API code or egress domain settings.
Reference domain: [`../../posthog/egress/github/`](../../posthog/egress/github/).
Transport choices: `EgressClient` / `AsyncEgressClient` for gated budgets, `RecordedEgressClient` for record-only.
Domain README must state identity, budget, lanes, headers, and sources.

## DNS and out-of-band host checks

Shared out-of-band denylist: [`../../posthog/security/crosslang/oob_domains.json`](../../posthog/security/crosslang/oob_domains.json).
Read [`../../posthog/security/crosslang/README.md`](../../posthog/security/crosslang/README.md) before edits.

- Add a domain only when the service exists to capture out-of-band interactions or DNS rebinding and has no legitimate production use.
- Update every mirror when the list changes. Rust mirror: [`../../rust/common/dns/src/oob_domains.rs`](../../rust/common/dns/src/oob_domains.rs).
- Coverage is checked by `test_oob_denylist_coverage.py` (see security.md and crosslang README).
- Any new DNS-resolution or outbound-host entry point must call the shared out-of-band domain check before dialing customer-controlled hosts.
- In Rust, use the shared DNS/OOB check path before connecting to customer hosts.

## Content Security Policy (CSP)

CSP is enforced by [`../../posthog/csp_middleware.py`](../../posthog/csp_middleware.py) (`CspMiddleware`).
Read [../../.agents/security.md](../../.agents/security.md#content-security-policy) before changing CSP or adding external resources.

| Rule                                                                                                         | Consequence                                               |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| New external script/font/style/image/frame/fetch origin needs the matching directive widened in the same PR. | Missing origin fails silently in browser.                 |
| `eval` and `new Function` do not run.                                                                        | Policy allows `wasm-unsafe-eval`, not JS eval.            |
| Inline script in Django template needs `nonce="{{ request.csp_nonce }}"`.                                    | Nonce comes from request middleware.                      |
| Inline `onclick`/`onsubmit` handlers cannot be made to work.                                                 | Move handler to a nonce'd script block.                   |
| CSP report endpoint/session parsing code is security-sensitive.                                              | Keep tests for malformed cookie/report endpoint behavior. |

## Django admin and Hoggium Admin console

- Django admin is for plain CRUD with limited Python tweaks (see architecture.md "Django admin").
- No new custom admin views/templates/scripts. Enforced by `[lint: no-new-custom-admin-views, no-new-custom-admin-templates]`.
- Staff workflows move to Hoggium Admin console: [`../../posthog/admin/console/`](../../posthog/admin/console/).
- Console routes are under `/admin/` and wrapped by `admin.site.admin_view`.
- Staff operations stay in console Python callables; never move them to DRF/MCP/API keys.
- Use `/extending-the-admin-console` before adding/changing panels, operations, or tools.

## Activity logging

Activity log is an audit trail. Product/API behavior is in [02-backend-core.md](02-backend-core.md).
For model audit coverage, use `/adding-activity-logging`.

Security notes:

- Do not log secrets or raw credential material in activity detail fields.
- Keep actor scoping explicit; writes outside request context must pass actor deliberately.
- QuerySet `.update()`, `bulk_create()`, and raw SQL bypass model signals; audit those paths explicitly.

## AI gateway

- App code sends inference through the Go AI gateway. Provider API keys are never the client.
- Gateway behavior changes land in `PostHog/ai-gateway`; this repo only calls it.
- Build callers with helpers in [`../../posthog/llm/gateway_client.py`](../../posthog/llm/gateway_client.py).
- Use `/calling-the-ai-gateway` before adding/changing a gateway caller.
- Use `phs_`/`pha_` credentials with `llm_gateway:read`; do not expose shared secrets to untrusted runtimes.
- Sandbox gateway access is controlled by `SANDBOX_AI_GATEWAY_*` settings and token-mint gates (`BACKGROUND_AGENTS_ORIGINS`, `MINTABLE_PRODUCTS`, related tests).

## Public repository rule

From [../../AGENTS.md](../../AGENTS.md):

- This repository is public. Branch names, commits, PR text, comments, screenshots, tests, fixtures, and sample data are public forever.
- Never publish private incidents, customer data, private conversations, unreleased roadmap details, or security-sensitive implementation details.
- Derived data is not synthetic. Do not copy real customer material and "anonymize" it.
- Invent sample data from required properties. Use reserved domains like `example.com` and fake identifiers/tokens.
- Before first push, check the full diff for session-derived sensitive material.

## Privacy and self-capture

- Self-capture and CSP reporting are off by default in this fork. See [../../README.md](../../README.md) ("No external telemetry").
- If self-capture or CSP reporting is enabled, data goes to the operator's own Hoggium instance, not PostHog Cloud.
- Do not add hidden telemetry defaults or external reporting endpoints.

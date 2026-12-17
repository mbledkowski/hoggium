# Configuring OAuth app credentials (register → code → environment)

A Hoggium-registered OAuth source (`SourceFieldOauthConfig`, `OAuthMixin`, a new `IntegrationKind`)
needs the OAuth **app** `client_id` / `client_secret` wired through settings and runtime configuration. The connector stays
dormant and the OAuth auth method fails closed (`"<Source> app not configured"`) until credentials are configured.

## 1. Register the OAuth client with the provider

Get a `client_id` / `client_secret` from the provider (their dashboard, or a dynamic-registration API
like Resend's `POST /oauth/register`). Register the callback URL for your Hoggium instance — providers pin
`redirect_uri` to an exact match:

- `https://<your-hoggium-host>/integrations/<kind>/callback`
- `http://localhost:8010/integrations/<kind>/callback` (local development)

Never commit `client_secret` to git.

## 2. Code — declare the env vars

`posthog/settings/integrations.py` (convention: `<SOURCE>_APP_CLIENT_ID` / `<SOURCE>_APP_CLIENT_SECRET`,
empty defaults so the app imports and fails closed when unset):

```python
RESEND_APP_CLIENT_ID = get_from_env("RESEND_APP_CLIENT_ID", "")
RESEND_APP_CLIENT_SECRET = get_from_env("RESEND_APP_CLIENT_SECRET", "")
```

Then wire the `oauth_config_for_kind()` branch (raise `NotImplementedError("<Source> app not configured")`
when either is empty — that's the fail-closed message users see).

A provider that issues no static secret needs more than two vars, and the rest of this page still
applies to each of them. Apple Ads is the worked example: the registration is a key pair, so it
declares `APPLE_ADS_APP_CLIENT_ID`, `APPLE_ADS_APP_TEAM_ID`, `APPLE_ADS_APP_KEY_ID` and
`APPLE_ADS_APP_PRIVATE_KEY`, and `posthog/models/integration/apple_ads.py` signs a short-lived
assertion from them on every config build. Treat all four as secrets in step 3.

## 3. Environment configuration

Pass the environment variables (`<SOURCE>_APP_CLIENT_ID`, `<SOURCE>_APP_CLIENT_SECRET`, and any provider-specific keys) to both:

- the Django web process (runs OAuth authorize, callback, and token exchange), and
- the Temporal data-warehouse worker (re-mints access tokens during syncs).

Store live secret values in your deployment's secret manager or untracked `.env` file, never in git or agent output.

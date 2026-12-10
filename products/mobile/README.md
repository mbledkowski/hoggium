# Hoggium mobile

A standalone Expo + React Native app for iOS and Android, named **Hoggium**.
It is a quick-triage companion to your Hoggium instance:
open your latest reports, hand them to the Hoggium agent, answer its questions,
review the PR it opens, reassign, resolve, dismiss, mark read, or chat with Hoggium AI about a report.

Demo mode renders the whole design from fixture data with no network.
Signed in, the same screens read your configured Hoggium instance API.

This directory is its own pnpm workspace with its own lockfile.
The repo root workspace excludes it, so run everything from here.

## Run it

```sh
cd products/mobile
pnpm install          # needs the Node version in .node-version and pnpm 10
pnpm ios              # build the dev client, open it in the iOS simulator and start Metro
pnpm web              # Expo web in the browser, used for render checks; copies CanvasKit to public/ first
pnpm android          # build the dev client and open it in an Android emulator
pnpm start            # Metro only, for a dev client that is already installed
```

`pnpm ios` needs Xcode with an iOS simulator runtime, and CocoaPods.
The first build takes about 10 minutes. Later builds reuse the Xcode cache.
If another Metro already uses port 8081, run `pnpm ios --port 8181`.
If the app says it cannot load the project from your network address, see [Troubleshooting](docs/TESTING.md#troubleshooting).

### Demo mode

Demo mode shows fixture reports and needs no Hoggium account or network.
It is available in every build, including preview and store builds, so app reviewers can try the app without an account.
To start it, tap **Try the demo** on the sign-in screen. This is the only way to start demo mode in a release build.
Open **Views → Sessions** to play simulated recordings, try **Moment** and **Full recording**, and browse the feed's sources.
To leave it, tap **Exit demo** in Settings.
The app saves demo mode on the device, so a demo session continues after the app relaunches.

Development bundles (`__DEV__`), including local Metro sessions, also have a demo mode toggle in Settings.
To start a development bundle in demo mode, set `EXPO_PUBLIC_DEMO_MODE=1` when you start Metro:

```sh
EXPO_PUBLIC_DEMO_MODE=1 pnpm ios
EXPO_PUBLIC_DEMO_MODE=1 pnpm web
```

The flag sets only the first value. The app saves demo mode on the device, so after you leave demo mode in Settings the flag has no effect until you reinstall the app.
Metro inlines `EXPO_PUBLIC_*` values when it bundles, so restart Metro with `--clear` after you change one.

Deep links open screens directly, for example in the simulator:

```sh
xcrun simctl openurl booted "posthog://inbox"
xcrun simctl openurl booted "posthog://report/demo-report-load-time"
xcrun simctl openurl booted "posthog://report/demo-report-load-time/details"
```

A build made with `APP_VARIANT=development` or `preview` uses the `posthog-dev://` or `posthog-preview://` scheme instead.

### Sign in to a local or self-hosted backend

Run a local Hoggium stack, wait for migrations, then register the local OAuth application and seed data if needed:

```sh
python manage.py setup_local_dev --json
python manage.py check_local_dev --json
```

From this mobile workspace, build the development app:

```sh
APP_VARIANT=development pnpm ios
```

On the sign-in screen, the instance URL defaults to `http://localhost:8010` on iOS/web and `http://10.0.2.2:8010` on Android emulator (or `EXPO_PUBLIC_HOGGIUM_HOST` when set).
Enter the OAuth client ID registered on your Hoggium instance (or set `EXPO_PUBLIC_OAUTH_CLIENT_ID`), then sign in and approve access.
The browser returns through `posthog-dev://callback` in development builds (`posthog://callback` in production, `posthog-preview://callback` in preview).

The iOS simulator reaches the host machine via `http://localhost:8010`.
The Android emulator reaches the host machine via `http://10.0.2.2:8010` (or `http://localhost:8010` after `adb reverse tcp:8010 tcp:8010`).
A physical device requires a reachable HTTPS instance with a registered OAuth client.
The web preview supports render checks; native OAuth sign-in needs iOS or Android.
See [Authenticated local checks](docs/TESTING.md#authenticated-local-checks) for the backend and device checklist.

### Environment variables

| Variable | Use |
| --- | --- |
| `EXPO_PUBLIC_HOGGIUM_HOST` | Default instance URL prefilled on the sign-in screen (defaults to `http://localhost:8010` on iOS/web and `http://10.0.2.2:8010` on Android). |
| `EXPO_PUBLIC_OAUTH_CLIENT_ID` | Default OAuth client ID prefilled on the sign-in screen. |
| `EXPO_PUBLIC_APP_LINK_HOSTS` | Optional comma-separated HTTPS hostnames for iOS universal links and Android app links. |
| `EXPO_PUBLIC_LIVE_STATS_HOST` | Optional live-events stats service URL for the Live tab; when unset, Live uses HogQL queries against the signed-in instance. |
| `EXPO_PUBLIC_POSTHOG_KEY` | Optional project API key for app analytics. Both `EXPO_PUBLIC_POSTHOG_KEY` and `EXPO_PUBLIC_POSTHOG_HOST` must be set; otherwise analytics stay off. |
| `EXPO_PUBLIC_POSTHOG_HOST` | Optional host for app analytics. No default cloud host is used. |
| `EXPO_PUBLIC_POSTHOG_REPLAY` | `1` opts an internal native build into masked demo-only recording when analytics are configured. |
| `EXPO_PUBLIC_POSTHOG_HANDOFF` | `1` enables internal-build handoff correlation. |
| `EXPO_PUBLIC_DEMO_MODE` | `1` starts a development bundle in demo mode. Release bundles ignore it, so **Try the demo** is the only way into demo mode there. |
| `APP_VARIANT` | Build-time only: `development`, `preview` or `production` (the default). Sets app name, bundle id, URL scheme, App Group and icon so variants install side by side. |
| `GOOGLE_SERVICES_JSON` | Build-time only: path to the Firebase `google-services.json` that Android push needs. Locally, a `google-services.json` in this directory is used when present. |

For local runs, put them in `.env.local` (git ignores it). Expo loads it when Metro starts.
A local run without `APP_VARIANT` builds the production identity, while Metro bundles run as development builds and show the environment ribbon and Settings Environment group.
## Check

```sh
pnpm check:expo       # compare installed Expo SDK compatibility metadata
pnpm typecheck        # Expo compatibility check, then tsc --noEmit
pnpm lint             # biome check .   (pnpm fix to apply fixes)
pnpm test             # jest (jest-expo preset)
npx expo-doctor
```

`pnpm check:expo` compares dependencies with the installed Expo SDK's bundled compatibility metadata.
It does not compare newer patch metadata from a remote service.
`pnpm typecheck` runs this check automatically before TypeScript.

## Assets

All mobile logos, splash images, favicons, and app icons are generated from the Hoggium brand SVGs in `assets/brand/`.
With `rsvg-convert` installed, run `pnpm brand:generate all` from `products/mobile` to regenerate `src/ui/icons/brandLogos.json`, `assets/splash-icon*.png`, `assets/icon.png`, `assets/adaptive-icon.png`, `assets/favicon.png`, and `assets/app.icon/Assets/logo*.png`.
Then run `uv run --with pillow python scripts/make_variant_icons.py` to refresh the `DEV` and `PREVIEW` variant icons.
## Docs

- [Architecture](docs/ARCHITECTURE.md): directory map, data flow, module boundaries, hook surface
- [Design](docs/DESIGN.md): tokens, component inventory, how handoff CSS values map to React Native
- [Decisions](docs/DECISIONS.md): choices the build contract left open
- [Gaps](docs/GAPS.md): known gaps and local-only behavior
- [API](docs/API.md), [Push](docs/PUSH.md)
- [Live](docs/LIVE.md): the Web analytics Live screen, its queries, polling and budget
- [Testing](docs/TESTING.md): authenticated local checks and demo walkthroughs on the iOS simulator with Argent

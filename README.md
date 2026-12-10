# Hoggium

<img src="frontend/public/hoggium/hoggium-logo-readme.svg" alt="Hoggium" width="300">

<p>
  <img src="frontend/public/hoggium/ai-write-readme.svg" alt="AI:W" width="30" height="30" align="middle">
  <a href="#built-with-ai">AI agents write code, and maintainers review it.</a>
</p>

Hoggium is a self-hosted product analytics platform forked from [PostHog FOSS](https://github.com/PostHog/posthog-foss).
It runs on your own servers, requires no PostHog account, and sends no telemetry back to PostHog.

Existing open-source PostHog SDKs and the `posthog-js` snippet work as-is if you point them at your Hoggium URL.
Everything around the SDKs (deployment, defaults, naming, and integrations) is maintained independently in this fork.

## What you get

- Product analytics: trends, funnels, retention, paths, lifecycle, stickiness, and SQL/HogQL queries
- Feature flags and experiments
- Session replay
- Surveys
- Data warehouse imports, batch exports, and CDP destinations that you configure yourself
- Developer tools: the `hog` CLI, an MCP server, and a local dev stack

## Quickstart

### Local development

To run Hoggium locally for development or testing, install Docker (with Compose v2 and Buildx), Git LFS, and [mise](https://mise.jdx.dev/).
With Docker running, run these commands from your checkout:

```bash
git lfs pull
git submodule update --init --recursive
mise trust
mise install
bin/dev-exec hogli start
```

Once the stack is up, open [localhost:8010](http://localhost:8010).

A few helpful commands for day-to-day work:

- Load sample data from a second terminal with `bin/dev-exec hogli dev:demo-data`.
- Pick which services to run with `bin/dev-exec hogli dev:setup`.
- Run tests with `bin/dev-exec hogli test <path>`.
If your checkout previously ran the Redpanda broker, the first start with the current Compose files stops before Kafka starts: `kafka-legacy-check` finds data in the legacy `redpanda-data` volume (or a `redpanda/` layout inside `kafka-data`) and refuses, because Apache Kafka cannot read it and starting on a fresh volume would silently orphan the old data. A fresh checkout is unaffected. To proceed, back up or migrate the broker data, or explicitly remove the legacy volume (`docker volume rm <project>_redpanda-data`, where `<project>` is your Compose project name), then start again. Never point Kafka at the old Redpanda data directory.


In the default dev setup, the image export and heatmap renderers listen on `127.0.0.1:3007` and `127.0.0.1:3008`.

### Building the production image locally

If you want to build the production app image (including the frontend) from your local checkout, make sure Git LFS files are pulled first and run:

```bash
HOGGIUM_BUILD_TAG=test docker compose -f docker-compose.images.yml build app
```

This builds `hoggium-local/app:test` from your working tree, including uncommitted changes, without starting the stack or needing a domain.
To build the Node services image too, initialize the git submodules first and run `build app node` instead of `build app`.

### Production install (Hobby)

For a single-server Hobby deployment, start with an Ubuntu machine that has Docker (Compose v2 and Buildx), Git, Git LFS, at least 8 GB of RAM, and enough disk space for a source build.
Point a DNS A record at the server and keep ports 80 and 443 open.

From a new, empty directory outside any source checkout, run:

```bash
curl -fsSL https://raw.githubusercontent.com/mbledkowski/hoggium/HEAD/bin/deploy-hobby -o deploy-hobby
bash deploy-hobby latest hoggium.example.com
```

Use your own hostname in place of `hoggium.example.com` (do not pass `0.0.0.0` or a raw IP address).
The script clones the repository into `./hoggium`, builds the images, runs migrations, and starts the stack.
The first build takes 30 minutes or more.
Once it finishes, open your domain over HTTPS.

This installer is for fresh Hoggium deployments.
If you already run Hoggium, see [Upgrading](#upgrading).
The script does not migrate an upstream PostHog deployment.

Optional configuration before running the installer:

- Set `HOGGIUM_REPO_URL` to clone from a different Hoggium repository or a local checkout (committed changes only).
- Set `REGISTRY_URL` with `HOGGIUM_APP_TAG`, and `NODE_IMAGES_REGISTRY_URL` with `HOGGIUM_NODE_TAG`, to pull images from a mirror instead of building from source.
- Place a licensed city database at `share/GeoLite2-City.mmdb` if you want IP geolocation. Nothing is downloaded automatically.

## Send your first event

Open your instance, create a project, and copy its project API key.
Then initialize a compatible PostHog SDK with your instance URL:

```javascript
import posthog from 'posthog-js'

posthog.init('YOUR_PROJECT_API_KEY', { api_host: 'https://hoggium.example.com' })
posthog.capture('example_event')
```

## Integrations and rendering

Integrations stay off until you configure your own providers, and page rendering runs locally inside your Compose stack.

- **Self-capture** stays off unless you point it at a project on your own instance.
- **AI features** stay disabled unless you provide your own model provider key or a local AI gateway.
- **Email, SSO, and warehouse sources** use the providers you configure.
- **GeoIP** reads `share/GeoLite2-City.mmdb` if present, and omits location data otherwise.
- **Page rendering** (image exports and heatmap screenshots) uses a bundled Chromium renderer by default, listening only on the internal Compose network.

In a Hobby deploy, neither renderer exposes a public port.
`page-export` handles image exports, while `page-screenshot` captures heatmaps on an isolated network behind an egress proxy that blocks private addresses.
The installer generates `PAGE_RENDERER_TOKEN` in `.env` automatically, and the Chromium sandbox requires a host kernel where Docker permits unprivileged user namespaces.

If you prefer to run your own browserless-compatible renderer, set `BROWSERLESS_CDP_URL` or `HEATMAP_BROWSERLESS_URL` (along with the matching `*_TOKEN`) in `.env` and run `bin/upgrade-hobby`.
Leaving a variable unset uses the bundled renderer, setting a URL routes to your service, and setting an empty value (`KEY=`) turns that renderer off.

You can check that the bundled renderer is reachable from the worker container with:

```bash
docker-compose exec -T worker python -c "import urllib.request; print(urllib.request.urlopen('http://page-export:3000/healthz', timeout=5).read().decode())"
```

## Upgrading

Run `bin/upgrade-hobby` to update an existing Hobby deployment in place.
It pulls the latest source, adds any new keys or secrets to `.env` while preserving your existing settings, builds the updated images while the current stack keeps running, and then stops the stack and asks for confirmation before starting the new containers.

A few cases where the script stops rather than risking your data:

- Switching an existing Redpanda broker to Kafka in place, because Kafka cannot read Redpanda's stored data or consumer offsets. Plan that migration before retrying.
- Removing an existing Elasticsearch container while switching to PostgreSQL visibility. Back up or migrate your visibility index before decommissioning it.
- Upgrading an install created directly from Hoggium's own Compose files. Deploy into a fresh directory for those.

Project identity and fresh-install collisions:

- The installers preserve the `COMPOSE_PROJECT_NAME` recorded in the install's `.env` and ignore an ambient `COMPOSE_PROJECT_NAME` from the calling shell. If an existing install has no recorded project, set it to the project previously used before upgrading. The installers refuse rather than risk selecting the wrong volumes.
- The service-migration check runs before `.env` is mutated, before anything is pruned (the upgrade script never prunes for you, as pruning is host-wide), and before any stack is stopped. A direct `docker compose up` is guarded the same way by `kafka-legacy-check`.
- A fresh install refuses when containers or volumes for its Compose project already exist on the Docker host: use the existing install directory, or a separate Docker host or context.
- Installs created from an upstream PostHog checkout (a `posthog/` directory or a `POSTHOG_SECRET` in `.env`) are refused in place; install Hoggium in a new directory instead.

## How this fork differs

- **One origin.** Login, OAuth, OpenAPI, and SDK setup all target the instance you are running. Hosted Cloud regions, cross-region redirects, and employee login flows are removed.
- **No external telemetry.** Self-capture and CSP reporting are off by default. If you turn either on, the events go to your own Hoggium instance.
- **Open infrastructure.** Apache Kafka in KRaft mode replaces Redpanda, ZooKeeper continues to coordinate ClickHouse, and Temporal uses PostgreSQL visibility (matching upstream Hobby). Page rendering runs on bundled Chromium. DynamoDB Local remains available for development tests, though not in Hobby, and the PostHog training store is omitted.
- **Hoggium naming where it is safe to change.** Fork-owned packages, settings, and environment variables use Hoggium names. Existing Compose projects, database names, object-store buckets, historical Django labels, and SDK wire names stay unchanged to preserve data and compatibility.
- **Self-contained tooling.** Upstream automation that relied on PostHog accounts or credentials has been removed. Everything left runs directly from this checkout.

## Built with AI

Hoggium is developed with AI agents, which is what the badge at the top of this file indicates.
Under the [0RWX](https://0rwx.com/) model, **WRITE** means AI has read-write access to the repository and a human reviews the output and takes responsibility for it.

In practice, AI agents write and refactor large parts of this codebase while maintainers review the diffs, run the stack, and fix what breaks.
Treat generated code here the same way you would any other code under review.
Bug reports and pull requests are welcome, and a small reproduction that isolates what failed is especially helpful.

## License

See [LICENSE](LICENSE).
This fork keeps the upstream MIT terms and notices.
Third-party components, including the PostHog SDKs it works with, keep their own licenses.

> [!IMPORTANT]
# Hoggium Desktop

This is the source for the Hoggium desktop and web hosts and the agent framework that powers them.

Hoggium publishes no hosted builds, release feed or analytics. Install a build from your operator, and point the app at that operator's Hoggium instance.

Found a bug or want to share feedback? Open the account menu in Hoggium Desktop and select **Send feedback…**, or [open an issue](https://github.com/mbledkowski/hoggium/issues/new) on GitHub.

> [!NOTE]
> This directory lives at `products/desktop` inside the Hoggium repository. There is no separate clone: `cd products/desktop` and follow the setup below. It is a standalone pnpm workspace with its own lockfile and Node version.

## Development

### Prerequisites

- Node.js 22+
- pnpm 10.23.0

### Setup

```bash
# Install pnpm if you haven't already
npm install -g pnpm

# Install dependencies for all packages
pnpm install

# Optional: copy environment config
# Only needed for code signing (APPLE_*) and optional operator configuration
# (HOGGIUM_* for the instance target; VITE_POSTHOG_* only to send the app's own
# analytics to a project you choose).
# The app runs fine in dev without it.
cp .env.example .env

```

### Running in development

By default, `pnpm dev` uses phrocs (our custom process runner) to run the agent and code app in parallel. Hoggium has no prebuilt phrocs release to download: `pnpm install` and `pnpm dev` build it from the in-tree `tools/phrocs` with the pinned Go toolchain. It reads the `mprocs.yaml` config file. The binary lives at `bin/phrocs` and is git-ignored.

```bash
# Run both agent (watch mode) and code app in parallel
pnpm dev

# Or run them separately:
pnpm dev:agent  # Run agent in watch mode
pnpm dev:code   # Run code app
# Use mprocs instead of phrocs
pnpm dev:mprocs
```

> **Want to connect to a local Hoggium instance?** See [docs/LOCAL-DEVELOPMENT.md](./docs/LOCAL-DEVELOPMENT.md) for OAuth setup and connecting to localhost:8010.

### Utility scripts

Scripts in `scripts/` for development and debugging:

| Script | Description |
|--------|-------------|
| `scripts/clean-posthog-code-macos.sh` | Remove all Hoggium app data from macOS (caches, preferences, logs, saved state). Use `--app` flag to also delete Hoggium.app from /Applications. |
| `scripts/test-access-token.js` | Validate a Hoggium OAuth access token by testing API endpoints. Usage: `node scripts/test-access-token.js <token> <project_id> [region]` |

## Project structure

```text
products/desktop/
├── apps/
│   ├── code/            # Electron desktop app (React, Vite)
│   └── web/             # Web host (cloud-only)
├── packages/
│   ├── agent/           # TypeScript agent framework
│   ├── core/            # Shared business logic
│   ├── ui/              # Shared React UI
│   ├── workspace-server/ # Local filesystem, git, and process services
│   └── platform/        # Host capability interfaces
└── docs/                 # Development and operational guides
```

## Documentation

| File | Description |
|------|-------------|
| [Documentation index](./docs/README.md) | Development, architecture, testing, operations, and feature guides |
| [Desktop app guide](./apps/code/README.md) | Building, signing, distribution, and workspace configuration |
| [Mobile app](./apps/mobile) | Native mobile host in this repository |
| [Architecture and code rules](./AGENTS.md) | Source of truth for architecture, code style, and testing rules |
| [Contributing](./CONTRIBUTING.md) | How to contribute to Hoggium Desktop |

## Contributing

We love contributions big and small. See [CONTRIBUTING.md](./CONTRIBUTING.md) to get started.

---
title: Project structure
sidebar: Docs
showTitle: true
---

> **Note:** This page describes the layout of the Hoggium repository.

## Directory tree

```text
.
├── bin              # Shell scripts wrapped by hogli, the unified developer CLI
├── common           # Shared code: Hoggium SQL parser, HogVM, shared UI packages
├── tools            # Developer/CI tooling (hogli framework, hogli-commands, openapi-codegen, ...)
├── frontend         # React/TypeScript frontend application
│   └── src
│       └── layout   # App layout components (navigation, sidebars)
│       └── lib      # Reusable components and utilities
│       └── scenes   # Page-specific components
│       └── queries  # Query builder components
│       └── toolbar  # PostHog Toolbar code
├── livestream       # Golang service for live events API
├── playwright       # End-to-end tests using Playwright
├── nodejs           # Node.js service for event ingestion and plugins
├── posthog          # Django backend application
│   └── api          # REST API endpoints
│   └── clickhouse   # ClickHouse database interactions
│   └── hogql        # HogQL query language implementation
│   └── models       # Django ORM models
│   └── tasks        # Celery background tasks
├── products         # Product-specific code (vertical slices)
└── rust             # High-performance Rust services

*Selected subdirectories only
```

## Key directories

### `frontend`

The Hoggium web application, built with React and TypeScript. Uses [Kea](https://github.com/keajs/kea) for state management.

- `src/lib` – Reusable components and utilities
- `src/scenes` – Page-specific components organized by feature
- `src/queries` – Query builder and data visualization components
- `src/toolbar` – Code for the [PostHog Toolbar](https://posthog.com/docs/user-guides/toolbar)

### `posthog`

The Django backend application. Key subdirectories:

- `api` – REST API endpoints and serializers
- `clickhouse` – ClickHouse schema definitions and migrations
- `hogql` – Hoggium SQL query language compiler and executor
- `models` – Django ORM models (PostgreSQL)
- `tasks` – Celery background tasks

### `products`

Product-specific code organized as **vertical slices**. Each product folder contains its own backend (Django app), frontend (React), and optionally shared code. This structure allows features to evolve independently.

See the [products README](https://github.com/PostHog/posthog/blob/master/products/README.md) for detailed conventions.

The [Developer Experience team](/handbook/engineering/developer-experience) owns the product folder structure and the isolation rules between products. If your product doesn't fit the shape, ask in #team-devex before you work around it.

### `nodejs`

Node.js service responsible for:

- Event ingestion and processing
- Running plugins and data pipelines
- Webhook delivery

### `rust`

High-performance Rust services including:

- `capture` – Event capture endpoint
- `feature-flags` – Feature flag evaluation
- `cymbal` – Error tracking symbolication
- Various workers and utilities

### `common`

Shared code used across the codebase:

- `hogql_parser` – Hoggium SQL parser (C++)
- `hogvm` – Hog virtual machine
- `tailwind` – Shared Tailwind configuration

### `tools`

Developer and CI tooling, not imported by runtime code:

- `hogli` – Developer CLI framework (PyPI-publishable)
- `hogli-commands` – Hoggium-specific hogli commands
- `openapi-codegen` – OpenAPI client/spec generation
- (and others — see `tools/`)

### `playwright`

End-to-end tests using [Playwright](https://playwright.dev/). Tests live in the `e2e/` subdirectory.

### `livestream`

Golang service powering the live events feed in the **Activity** tab.

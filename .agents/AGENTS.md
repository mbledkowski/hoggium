# Hoggium base rules

Hoggium is a fork of posthog-foss.
A directory's own `AGENTS.md` wins locally. When an instruction file and the code disagree about a path, a command, or a convention, follow the code and fix the instruction in the same diff.

## Commands

- Environment comes from mise (`mise.toml`). When a command is not found, run it through `bin/dev-exec <command>`. `mise x -- <command>` does not run activation, so the Python venv may be missing.
- If local services are unavailable, report which checks could not run and what they need.
- Visual and UX work is not confirmed by reading code. Render the surface (running app, or Storybook in a headless browser) and compare before and after. A story written only for this check is scratch: keep it out of the commit.
- A main checkout with linked worktrees is the shared base. Create a worktree before you edit, also for a quick fix. Do not edit, commit, or switch branches in that main checkout.
- Tests: `hogli test <file_or_dir>` detects the type (Python, Jest, Playwright, Rust, Go). One test: `hogli test path/to/test.py::TestClass::test_method`. Also `--watch` and `--changed`.
- Lint Python: `ruff check . --fix` and `ruff format .`.
- Lint frontend: `pnpm --filter=@hoggium/frontend fix` (safe Oxlint fixes plus Oxfmt). `format` runs Oxfmt only. `lint` and `format:check` only verify.
- TypeScript check: `pnpm --filter=@hoggium/frontend typescript:check`.
- Build frontend: `pnpm --filter=@hoggium/frontend build`.
- Dev stack: `hogli start` (TUI), or `hogli up -d` with `hogli wait` and `hogli down` for detached mode.
- After you change serializers or viewsets, run `hogli build:openapi`. Never hand-edit generated files (`frontend/src/generated/core/`, `products/*/frontend/generated/`): change the source and regenerate.

## Commits and pull requests

- Use [conventional commits](https://www.conventionalcommits.org/en/v1.0.0/) for commit messages and PR titles: `<type>(<scope>): <description>`.
- Types: `feat` and `fix` touch production code. `chore` is everything else (docs, tests, config, CI, refactors of agent instructions). Scope is optional; use `aio` for AI observability.
- Description is lowercase, has no final period, and the first line stays under 72 characters.
- When a change touches user-facing behavior, an API, a setting, or a documented workflow, update an existing doc under `docs/` whose scope covers it. If none exists, change no docs and put the context in the PR description. A new `docs/**` file needs a person to request that specific document in the current conversation.
- PR body: use the applicable sections of [.github/pull_request_template.md](../.github/pull_request_template.md). Always fill `## 🤖 Agent context`, with the exact model that wrote the code. Attach a screenshot or recording for visual changes.
- Once a branch has an open PR, push increments without waiting for guidance, but batch related commits: each push runs CI.
- Never bypass pre-push hooks. Never merge a PR without explicit approval for that PR in the current conversation.

## Public repository

Everything you push is public: source, tests, fixtures, comments, branch names, commit messages, PR text, screenshots. A push cannot be taken back.
Before the first push of a branch, check that no customer conversation, support ticket, log, internal thread, private incident, unreleased roadmap detail, or private operational number reached the diff.

- Derived is not synthetic. Renaming names and domains in real material leaves it derived. Write sample data from a list of the properties a case must exercise, with the source closed.
- Use reserved domains (`example.com`), invented identifiers, and obviously fake tokens. Customers paste credentials into chats: none may survive, even in fragments.
- Do not claim "written fresh" without checking. A shared run of about 40 characters with the source means derived.
- Write context so a public contributor understands it from this repository alone. Summarize sensitive context at a high level without naming internal tools, accounts, or people.

## Security

- Agree on a private reporting channel with the maintainers before you disclose an unpatched vulnerability.
- Do not add new `INTERNAL_API_SECRET` callers. Every new encryption or signing purpose gets its own key: `ENCRYPTION_SALT_KEYS` is only for Django encrypted model fields, and `SECRET_KEY` takes no new purpose.
- The Content Security Policy in `CSPMiddleware` is enforced, and a refused resource shows no error. A script, font, stylesheet, image, frame, or `fetch` target on a new external origin needs its directive widened in the same PR. `eval` and `new Function` never run. An inline `<script>` in a Django template needs `nonce="{{ request.csp_nonce }}"`. An inline `onclick` or `onsubmit` attribute cannot work: use a nonce'd block.
- `.semgrep/rules/security/` is the enforced set: `semgrep --config .semgrep/rules/security/ .` checks a change locally.
- Read [security.md](security.md) before you touch auth, secrets, signing, raw SQL, HogQL strings, or the CSP.

## Read the guide for your area first

Before your first edit, plan, or review finding, open every guide whose area the task touches. A diff under review counts as the areas it changes.
Each row holds the full trigger.

| Guide                                      | Read it before you write or review                                                                                                                                                                                                                               |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [architecture.md](architecture.md)         | Application or dev-stack code in any language (model, view, serializer, task, React component): entrypoints, `team_id` scoping, personhog, transactions, API schemas, Celery and Temporal, outbound calls, storage, Django settings, Django admin, LLM inference |
| [code-style.md](code-style.md)             | Python; frontend code (component, kea logic, button, form); comments; tests; Markdown; a choice between quill and LemonUI                                                                                                                                        |
| [ci.md](ci.md)                             | A workflow, `.nvmrc`, a publish job, event ingestion, tests that read event properties, a flaky CI run                                                                                                                                                           |
| [agent-automation.md](agent-automation.md) | Automating a convention, configuring agent environment setup, editing lint-staged or pre-commit checks                                                                                                                                                           |
| [security.md](security.md)                 | Auth, secrets, encrypting or signing data, service-to-service calls, raw SQL, HogQL string building, a new external origin, an inline script under the CSP, a security-fix PR, a request for a security review                                                   |
| [docs/README.md](docs/README.md)           | Codebase structure, entrypoints, data flow, or an unfamiliar subsystem: index of the in-depth docs                                                                                                                                                               |

## Skills

A skill is a trigger: it fires on what the diff contains, whether you write that code or review it. Invoke the matching skill first.

Always:

- `/improving-drf-endpoints`: any DRF viewset or serializer change.
- `/django-migrations`: any Django migration, and any deletion of a model, table, column, or whole product, even with no migration file.
- `/clickhouse-migrations`: any ClickHouse migration.
- `/adopting-generated-api-types`: frontend code using `lib/api`, `api.get<`, `api.create<`, or handwritten API types.
- `/writing-ui-components`: creating, moving, splitting, or renaming any component or file under `frontend/src/` or `products/*/frontend/`.
- `/designing-ui`: any change a person can see in the UI, before you build it and before you report it done.
- `/working-with-charts`: a consumer of `@hoggium/quill-charts`. Inside the library, follow its package guide.
- `/writing-tests`: any change to what a pytest, Jest, or Playwright test asserts or sets up. Renames, formatting, and import sorts are exempt.
- `/writing-user-facing-copy`: any text a user reads, or a code change that adds or changes a visible string.
- `/writing-code-comments`: writing, editing, or reviewing a code comment.
- `/writing-pr-descriptions`: any PR body, before `gh pr create` or `gh pr edit --body`.

When in the area:

- `/writing-dataclasses`: a Python dataclass, or replacing a tuple or `dict[str, Any]` payload.
- `/announcing-behavior-changes`: a fix that changes what an existing user sees, or a change notice.
- `/verifying-changes`: choosing how to confirm a change before reporting done, or before starting Storybook, the stack, or Playwright.
- `/implementing-mcp-tools`: endpoints or `tools.yaml`.
- `/modifying-taxonomic-filter`: any TaxonomicFilter change.
- `/querying-local-postgres`: read-only inspection of the local app database.
- `/placing-product-frontend-code`: choosing between `products/<name>/frontend/` and `frontend/src/scenes/<name>/`.
- `/building-the-toolbar`: anything under `frontend/src/toolbar/`.
- `/organizing-conversations-code`: files under `products/conversations/`.
- `/integrating-with-posthog-ai`: scene context, custom instructions, tool-call reactions, or tool cards for Hoggium AI.
- `/sending-notifications`: notification support.
- `/extending-the-admin-console`: a panel, staff action, or tool in a `console.py`, or a Django admin action.
- `/routing-outbound-api-calls`: Python code that calls a third-party HTTP API, or anything under `posthog/egress/`.
- `/building-on-capture-v1`: sending events to capture, code under `rust/capture/` or `capture_internal`, a per-event option.
- `/writing-clickhouse-queries`: a ClickHouse call site (`sync_execute`, `execute_hogql_query`, a `QueryRunner`) and its `Workload`.
- `/adding-activity-logging`: activity logging for a model, a `model_activity_signal` receiver, or a missing activity-log entry.
- `/adding-inbound-webhooks`: an inbound webhook endpoint or consumer, or a verifier the `inbound-webhooks-go-through-ingress` rule flags.
- `/writing-skills`: skills in `.agents/skills/`.
- `/editing-agents-md`: any rule in an `AGENTS.md` or `llms.txt`.
- `/writing-evals`: eval suites, scorers, seeders, or the harness in `products/posthog_ai/`. Read [products/posthog_ai/evals/AGENTS.md](../products/posthog_ai/evals/AGENTS.md) for the seeded Hedgebox taxonomy and the rules for invented case data.
- `/authoring-ci-workflows`: any `.github/workflows` workflow, composite action, or reusable workflow.
- `/reviewing-personhog-protocol`: any personhog coordination-protocol change, or an exhaustive review of personhog code.
- `/splitting-oversized-modules`: splitting a Python module over about a thousand lines. Propose it, and land the move as a stacked base PR, not inside a feature diff.

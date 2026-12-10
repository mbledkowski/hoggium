# Hoggium Documentation

Developer-focused documentation alongside code. Update existing docs in the same PR as your code changes. Add a new doc only when a person asks for it.

## Structure

### `published/` - Upstream-published docs kept for reference

This tree mirrors documentation that upstream publishes on posthog.com. In this fork it stays in the repository for contributors. The URL mapping below is upstream's:

```text
docs/published/docs/surveys/...          →  posthog.com/docs/surveys/...
docs/published/handbook/engineering/...  →  posthog.com/handbook/engineering/...
```

**Examples:**

- `published/docs/surveys/sdk-feature-support.md` → `/docs/surveys/sdk-feature-support`
- `published/handbook/engineering/developing-locally.md` → `/handbook/engineering/developing-locally`

### `internal/` - Repository-only

Documentation that stays in the repository:

- Development workflows
- Migration patterns
- Team processes

**When to use**: Knowledge useful for contributors but not for end users of a Hoggium instance.

## Guidelines

- All published docs must have YAML frontmatter
- Use relative links between docs: `../contributing/index.md`
- Docs about Hoggium internals → here
- User product docs that still live upstream → the PostHog/posthog.com repository

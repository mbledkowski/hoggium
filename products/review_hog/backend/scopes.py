"""What each API scope object this product owns is for. See posthog/scope_docs.py."""

from posthog.scope_docs import ScopeDoc

SCOPE_DOCS = (
    ScopeDoc(
        object="code_review",
        name="Hoggium Review",
        plural="Hoggium Review reviews",
        description="Hoggium Review code reviews of your pull requests, plus repository settings and per-user review choices.",
        group="AI & context management tools",
    ),
)

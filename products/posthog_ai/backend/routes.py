from posthog.api.routing import RouterRegistry
from posthog.settings import EE_AVAILABLE

from products.posthog_ai.backend.api import TurnSuggestionsViewSet
from products.posthog_ai.backend.presentation.terminal_ai import TerminalAIViewSet


def register_routes(routers: RouterRegistry) -> None:
    routers.projects.register(r"terminal_ai", TerminalAIViewSet, "project_terminal_ai", ["team_id"])
    # The MCP tools viewset is backed by the ee/hogai tool registry, so a non-EE install serves none
    # of its routes. Terminal AI and turn suggestions do not need EE.
    if EE_AVAILABLE:
        from products.posthog_ai.backend.api.mcp_tools import MCPToolsViewSet  # noqa: PLC0415

        routers.projects.register(
            r"mcp_tools",
            MCPToolsViewSet,
            "project_mcp_tools",
            ["team_id"],
        )
    routers.projects.register(
        r"turn_suggestions",
        TurnSuggestionsViewSet,
        "project_turn_suggestions",
        ["team_id"],
    )

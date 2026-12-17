import uuid
from collections.abc import Mapping, Sequence
from typing import Any, Literal, TypeVar

import anthropic
import structlog
from pydantic import BaseModel, ValidationError

from posthog.exceptions_capture import capture_exception
from posthog.llm.gateway_client import GatewayNotConfiguredError, build_anthropic_client
from posthog.models import Team, User

logger = structlog.get_logger(__name__)

_TIMEOUT_SECONDS = 120
_MAX_OUTPUT_TOKENS = 16000

Schema = TypeVar("Schema", bound=BaseModel)


def invoke_structured(
    *,
    team: Team,
    user: User,
    model: str,
    effort: Literal["low", "medium", "high"],
    feature: str,
    schema: type[Schema],
    system: str,
    human: str,
    excluded_values: frozenset[str],
    allowed_values: Mapping[str, Sequence[str]] | None = None,
) -> Schema | None:
    """One Claude call that answers in `schema`, or None when no AI gateway is configured, the call fails or
    the answer does not fit.

    The call runs in privacy mode, so the gateway captures no prompt or output from it.
    """
    try:
        client = build_anthropic_client(
            ai_product="workflows",
            trace_id=f"workflows-{feature}-{uuid.uuid4()}",
            properties={"ai_feature": feature, "team_id": str(team.id)},
            distinct_id=str(user.distinct_id),
            team_id=team.id,
            privacy_mode=True,
        )
    except GatewayNotConfiguredError:
        logger.info("workflows.data_suggestions.llm_unavailable", team_id=team.id, feature=feature)
        return None
    try:
        response = client.messages.create(
            model=model,
            max_tokens=_MAX_OUTPUT_TOKENS,
            system=system,
            messages=[{"role": "user", "content": human}],
            # Current Claude models only think adaptively, and a forced tool call does not work with thinking.
            # The API's own JSON schema output does.
            thinking={"type": "adaptive"},
            timeout=_TIMEOUT_SECONDS,
            extra_body={
                "output_config": {
                    "effort": effort,
                    "format": {
                        "type": "json_schema",
                        "schema": strict_schema(schema, excluded_values, allowed_values or {}),
                    },
                }
            },
        )
        return schema.model_validate_json(_response_text(response.content))
    except ValidationError as error:
        # The error's input holds model output, which can carry project content, so only types and paths are logged.
        logger.warning(
            "workflows.data_suggestions.llm_malformed",
            team_id=team.id,
            feature=feature,
            errors=[{"type": item["type"], "loc": item["loc"]} for item in error.errors(include_input=False)],
        )
        return None
    except Exception as error:
        logger.warning("workflows.data_suggestions.llm_failed", team_id=team.id, feature=feature, exc_info=True)
        if not _is_gateway_credit_refusal(error):
            capture_exception(error, {"team_id": team.id, "ai_feature": feature})
        return None


def _is_gateway_credit_refusal(error: Exception) -> bool:
    # The gateway marks its own credit refusals with X-PostHog-Denial. A team that is out of credits gets these by
    # design, so they are not errors. A 402 without that header is the provider refusing the gateway's account.
    return (
        isinstance(error, anthropic.APIStatusError)
        and error.status_code == 402
        and bool(error.response.headers.get("X-PostHog-Denial"))
    )


def strict_schema(
    schema: type[BaseModel], excluded_values: frozenset[str], allowed_values: Mapping[str, Sequence[str]]
) -> dict[str, Any]:
    # The API's JSON schema output requires every object to forbid properties the schema does not list.
    # Removing a value from every enum means the model cannot pick a channel the team has not connected.
    # A property in `allowed_values` only accepts those strings, so the model cannot make up an event name. It is
    # restricted after the exclusions, so an event named like a channel stays available.
    def close_objects(node: Any) -> None:
        if isinstance(node, dict):
            if node.get("type") == "object":
                node["additionalProperties"] = False
            if isinstance(node.get("enum"), list):
                node["enum"] = [value for value in node["enum"] if value not in excluded_values]
            for value in node.values():
                close_objects(value)
        elif isinstance(node, list):
            for value in node:
                close_objects(value)

    def restrict(node: Any) -> None:
        if isinstance(node, dict):
            if node.get("type") == "object":
                for name, values in allowed_values.items():
                    if name in node.get("properties", {}):
                        _restrict_strings(node["properties"][name], list(values))
            for value in node.values():
                restrict(value)
        elif isinstance(node, list):
            for value in node:
                restrict(value)

    json_schema = schema.model_json_schema()
    close_objects(json_schema)
    restrict(json_schema)
    return json_schema


def _restrict_strings(property_schema: dict[str, Any], values: list[str]) -> None:
    # A nullable string is `anyOf: [{type: string}, {type: null}]`, so the enum goes on the string branch.
    branches = property_schema.get("anyOf", [property_schema])
    for branch in branches:
        if branch.get("type") == "string":
            branch["enum"] = values


def _response_text(content: Sequence[Any]) -> str:
    # With thinking on, the answer is the text blocks after the thinking blocks.
    return "".join(block.text for block in content if getattr(block, "type", "") == "text")

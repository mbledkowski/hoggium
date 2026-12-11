"""The rules an AI report's prompt and stored query plan must pass, kept apart from the planner.

The web process imports this module to check a subscription write and to describe a stored plan, so
it pulls in neither the LLM planner nor its enterprise dependencies. `spec_generator` builds on it:
it cleans a prompt with `sanitize_prompt` and reuses a stored plan only after
`validate_stored_query_plan` accepts it.
"""

import re
from dataclasses import dataclass
from typing import Optional

from pydantic import ValidationError

from posthog.schema import SubscriptionAIPromptMaxLength

from posthog.security.llm_prompt_sanitization import sanitize_user_text

from products.subscriptions.backend.facade.contracts import PromptRejectedError
from products.subscriptions.backend.models.subscription import AIQueryPlanStatus
from products.subscriptions.backend.temporal.ai_subscription.schemas import QueryPlan, ReportTemplate

# Single source of truth lives in the generated schema (frontend/src/queries/schema/schema-general.ts),
# so the backend limit and the frontend's cannot drift. Read the field default rather than
# instantiating: the generated RootModel carries a Field() default, which the pydantic mypy plugin
# treats as a required __init__ arg.
PROMPT_MAX_LENGTH: int = int(SubscriptionAIPromptMaxLength.model_fields["root"].default)
_ESCAPED_NEWLINE_LINE_RE = re.compile(r"(?:\\n|\\r\\n)+")

# Bumping invalidates every frozen plan (they lazily re-plan on next delivery), so prompt/harness
# improvements reach existing subscriptions instead of only new ones.
AI_QUERY_PLAN_VERSION = 10


def sanitize_prompt(raw: str | None) -> str:
    """Clean an AI report prompt. Raises `PromptRejectedError` when the prompt is unusable."""
    if not raw or not raw.strip():
        raise PromptRejectedError("Prompt is empty.")
    if len(raw.strip()) > PROMPT_MAX_LENGTH:
        raise PromptRejectedError(f"Prompt exceeds {PROMPT_MAX_LENGTH} characters.")

    cleaned = sanitize_user_text(raw, max_len=PROMPT_MAX_LENGTH, preserve_newlines=True, strip_tags=False)
    cleaned = "\n".join(
        "" if _ESCAPED_NEWLINE_LINE_RE.fullmatch(line) else line for line in cleaned.split("\n")
    ).strip()
    if not cleaned:
        raise PromptRejectedError("Prompt is empty.")

    return cleaned


class StoredPlanInvalidError(Exception):
    """A persisted query plan no longer validates (e.g. the `QueryPlan` schema changed since it was
    frozen). The caller should self-heal by re-planning live rather than failing the delivery — unlike
    `PromptRejectedError` (bad user input), this is recoverable and must not auto-disable the sub."""

    def __init__(
        self,
        message: str,
        *,
        status: AIQueryPlanStatus = AIQueryPlanStatus.NOT_FROZEN,
    ) -> None:
        super().__init__(message)
        self.status = status


@dataclass(frozen=True)
class StoredQueryPlanEnvelope:
    plan: QueryPlan
    relevant_events: tuple[str, ...]
    template: Optional[ReportTemplate] = None


def validate_stored_query_plan(ai_query_plan: object) -> StoredQueryPlanEnvelope:
    """Validate untrusted JSON from the subscription row and return its reusable inputs."""
    if not isinstance(ai_query_plan, dict):
        raise StoredPlanInvalidError("Stored query plan envelope is malformed.")

    version = ai_query_plan.get("version")
    # bool is an int subclass in Python, but never a meaningful compatibility version.
    if type(version) is not int:
        raise StoredPlanInvalidError("Stored query plan version is malformed.")
    if version != AI_QUERY_PLAN_VERSION:
        raise StoredPlanInvalidError(
            "Stored query plan version is stale.",
            status=AIQueryPlanStatus.PLANNER_UPDATED,
        )

    try:
        plan = QueryPlan.model_validate(ai_query_plan.get("plan"))
    except ValidationError as exc:
        raise StoredPlanInvalidError("Stored query plan is malformed.") from exc

    raw_relevant_events = ai_query_plan.get("relevant_events")
    if raw_relevant_events is None:
        relevant_events: tuple[str, ...] = ()
    elif isinstance(raw_relevant_events, list) and all(isinstance(event, str) for event in raw_relevant_events):
        relevant_events = tuple(raw_relevant_events)
    else:
        raise StoredPlanInvalidError("Stored query plan relevant events are malformed.")

    raw_template = ai_query_plan.get("template")
    try:
        template = ReportTemplate.model_validate(raw_template) if raw_template is not None else None
    except ValidationError as exc:
        raise StoredPlanInvalidError("Stored report template is malformed.") from exc
    if template is not None and (
        set(template.bindings) != set(template.slot_ids())
        or any(binding.step_index >= len(plan.steps) for binding in template.bindings.values())
    ):
        raise StoredPlanInvalidError("Stored report template bindings are malformed.")

    return StoredQueryPlanEnvelope(plan=plan, relevant_events=relevant_events, template=template)


def get_ai_query_plan_status(ai_query_plan: object | None) -> AIQueryPlanStatus:
    try:
        validate_stored_query_plan(ai_query_plan)
    except StoredPlanInvalidError as exc:
        return exc.status
    return AIQueryPlanStatus.FROZEN


def resolve_ai_query_plan_status(
    *,
    initial_status: AIQueryPlanStatus,
    freshly_planned: bool,
    generated_plan_frozen: bool,
) -> AIQueryPlanStatus:
    """Resolve the immutable state recorded on a completed delivery."""
    if not freshly_planned:
        return AIQueryPlanStatus.FROZEN
    if not generated_plan_frozen:
        return AIQueryPlanStatus.NOT_FROZEN
    if initial_status == AIQueryPlanStatus.PLANNER_UPDATED:
        return AIQueryPlanStatus.PLANNER_UPDATED
    return AIQueryPlanStatus.FROZEN

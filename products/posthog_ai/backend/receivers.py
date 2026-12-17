"""Connect task-run turn-completed receivers for posthog_ai."""

from products.posthog_ai.backend.reply_suggestions.dispatch import enqueue_reply_suggestions_on_turn_completed
from products.posthog_ai.backend.turn_suggestions.dispatch import enqueue_turn_suggestion_on_turn_completed
from products.tasks.backend.facade.task_run_signals import connect_task_run_turn_completed


def connect() -> None:
    connect_task_run_turn_completed(
        enqueue_turn_suggestion_on_turn_completed, dispatch_uid="posthog_ai_turn_suggestion_on_turn_completed"
    )
    connect_task_run_turn_completed(
        enqueue_reply_suggestions_on_turn_completed, dispatch_uid="posthog_ai_reply_suggestions_on_turn_completed"
    )

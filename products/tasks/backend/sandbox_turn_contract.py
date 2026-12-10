"""Completion events emitted by the sandbox and classified by the agent proxy."""

from __future__ import annotations

from typing import Any

TURN_COMPLETE_METHOD = "_posthog/turn_complete"
BACKGROUND_TURN_COMPLETE_METHOD = "_posthog/background_turn_complete"

STOP_REASON_END_TURN = "end_turn"
STOP_REASON_IDLE_RESUME = "idle_resume"

PI_RUNTIME_ERROR_MESSAGE = "The agent runtime failed."


def _notification(event: dict[str, Any]) -> dict[str, Any] | None:
    if event.get("type") != "notification":
        return None
    notification = event.get("notification")
    return notification if isinstance(notification, dict) else None


def _pi_turn_completed(event: dict[str, Any]) -> dict[str, Any] | None:
    if event.get("type") != "pi_event":
        return None
    inner = event.get("event")
    return inner if isinstance(inner, dict) and inner.get("type") == "turn_completed" else None


def is_turn_complete(event: dict[str, Any]) -> bool:
    if _pi_turn_completed(event) is not None:
        return True
    notification = _notification(event)
    if notification is None:
        return False
    if notification.get("method") == TURN_COMPLETE_METHOD:
        return True
    result = notification.get("result")
    return isinstance(result, dict) and result.get("stopReason") == STOP_REASON_END_TURN


def pi_turn_error(event: dict[str, Any]) -> bool:
    completed = _pi_turn_completed(event)
    return completed is not None and completed.get("stopReason") == "error"


def turn_completed_successfully(event: dict[str, Any]) -> bool:
    if event.get("type") == "pi_event":
        completed = _pi_turn_completed(event)
        return completed is not None and completed.get("stopReason") == STOP_REASON_END_TURN
    notification = _notification(event)
    if notification is None:
        return False
    payload = notification.get("params" if notification.get("method") == TURN_COMPLETE_METHOD else "result")
    return isinstance(payload, dict) and payload.get("stopReason") == STOP_REASON_END_TURN


def is_background_turn_complete(event: dict[str, Any]) -> bool:
    notification = _notification(event)
    return notification is not None and notification.get("method") == BACKGROUND_TURN_COMPLETE_METHOD


def is_idle_resume_turn_complete(event: dict[str, Any]) -> bool:
    notification = _notification(event)
    if notification is None or notification.get("method") != TURN_COMPLETE_METHOD:
        return False
    params = notification.get("params")
    return isinstance(params, dict) and params.get("stopReason") == STOP_REASON_IDLE_RESUME


def turn_complete_trace_id(event: dict[str, Any]) -> str | None:
    notification = _notification(event)
    if notification is None or notification.get("method") != TURN_COMPLETE_METHOD:
        return None
    params = notification.get("params")
    if not isinstance(params, dict):
        return None
    trace_id = params.get("traceId")
    return trace_id if isinstance(trace_id, str) else None

"""Temporal wiring re-exports: the only path core may use to register this product's workflows,
activities and schedule.

Kept apart from ``facade/api.py`` so ``temporalio`` stays off the light data-surface import path.
AI-only workflows and activities are added by ``temporal/__init__.py`` only where the enterprise
package exists; the schedule and the standard delivery pipeline are registered in every edition.
"""

from posthog.temporal.common.registration import QueueBinding, TemporalRegistration

from products.subscriptions.backend.temporal import ACTIVITIES, WORKFLOWS
from products.subscriptions.backend.temporal.schedule import create_schedule_all_subscriptions_schedule

__all__ = [
    "ACTIVITIES",
    "WORKFLOWS",
    "create_schedule_all_subscriptions_schedule",
]

TEMPORAL = TemporalRegistration(
    queues=(
        QueueBinding(
            queue_setting="ANALYTICS_PLATFORM_TASK_QUEUE", workflows=tuple(WORKFLOWS), activities=tuple(ACTIVITIES)
        ),
    ),
    schedules=(create_schedule_all_subscriptions_schedule,),
)

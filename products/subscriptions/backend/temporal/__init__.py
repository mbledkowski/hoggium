from typing import TYPE_CHECKING

from django.conf import settings

from products.subscriptions.backend.temporal.activities import (
    advance_next_delivery_date,
    create_delivery_record,
    create_export_assets,
    deliver_subscription,
    deliver_subscription_v2,
    fetch_due_subscriptions_activity,
    notify_subscription_delivery_failure,
    update_delivery_record,
    validate_subscription_for_delivery,
)
from products.subscriptions.backend.temporal.snapshot_activities import snapshot_subscription_insights
from products.subscriptions.backend.temporal.workflows import (
    HandleSubscriptionValueChangeWorkflow,
    ProcessSubscriptionWorkflow,
    ScheduleAllSubscriptionsWorkflow,
)

if TYPE_CHECKING:
    from posthog.temporal.common.registration import ActivityDefinition

# Standard insight/dashboard deliveries. `snapshot_subscription_insights` stays here in every
# edition: the workflow always schedules it, and the activity itself skips the AI summary where the
# enterprise package is missing.
WORKFLOWS = [
    ScheduleAllSubscriptionsWorkflow,
    HandleSubscriptionValueChangeWorkflow,
    ProcessSubscriptionWorkflow,
]

ACTIVITIES: list[ActivityDefinition] = [
    fetch_due_subscriptions_activity,
    validate_subscription_for_delivery,
    create_export_assets,
    deliver_subscription,
    deliver_subscription_v2,
    notify_subscription_delivery_failure,
    advance_next_delivery_date,
    create_delivery_record,
    update_delivery_record,
    snapshot_subscription_insights,
]

if settings.EE_AVAILABLE:
    # The AI report pipeline runs on ee.hogai (planner, LLM clients, credit budget), so it is
    # registered only where that package exists.
    from products.subscriptions.backend.temporal.ai_subscription.activities import generate_ai_subscription_report
    from products.subscriptions.backend.temporal.workflows import ProcessAISubscriptionWorkflow

    WORKFLOWS.append(ProcessAISubscriptionWorkflow)
    ACTIVITIES.append(generate_ai_subscription_report)

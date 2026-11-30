"""The billing alerts Temporal code that core's worker and scheduler host.

Only core's Temporal loaders read ``TEMPORAL``."""

from django.conf import settings

from posthog.temporal.common.registration import QueueBinding, TemporalRegistration

# Every billing alerts activity evaluates spend through the ee/billing manager, so a non-EE install
# hosts none of these workflows or schedules.
if settings.EE_AVAILABLE:
    from products.billing_alerts.backend.temporal import (  # noqa: PLC0415 — imports ee/, which a non-EE install does not ship
        ACTIVITIES as BILLING_ALERTS_ACTIVITIES,
        PLATFORM_EVALUATION_ACTIVITIES as BILLING_PLATFORM_EVALUATION_ACTIVITIES,
        PLATFORM_EVALUATION_WORKFLOWS as BILLING_PLATFORM_EVALUATION_WORKFLOWS,
        WORKFLOWS as BILLING_ALERTS_WORKFLOWS,
    )
    from products.billing_alerts.backend.temporal.schedule import (  # noqa: PLC0415 — same
        create_schedule_due_billing_alert_checks_schedule,
    )

    TEMPORAL = TemporalRegistration(
        queues=(
            QueueBinding(
                queue_setting="BILLING_TASK_QUEUE",
                workflows=tuple(BILLING_ALERTS_WORKFLOWS),
                activities=tuple(BILLING_ALERTS_ACTIVITIES),
            ),
            QueueBinding(
                queue_setting="ALERTS_PLATFORM_EVALUATION_TASK_QUEUE",
                workflows=tuple(BILLING_PLATFORM_EVALUATION_WORKFLOWS),
                activities=tuple(BILLING_PLATFORM_EVALUATION_ACTIVITIES),
            ),
        ),
        schedules=(create_schedule_due_billing_alert_checks_schedule,),
    )
else:
    TEMPORAL = TemporalRegistration()

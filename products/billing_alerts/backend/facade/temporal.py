"""The billing alerts Temporal code that core's worker and scheduler host.

Only core's Temporal loaders read ``TEMPORAL``."""

from posthog.temporal.common.registration import TemporalRegistration

TEMPORAL = TemporalRegistration()

from posthog.exceptions import ClickHouseQueryMemoryLimitExceeded

from products.subscriptions.backend.temporal.types import UNDISCLOSED_QUERY_ERROR_TYPES


def test_undisclosed_query_error_types_track_the_exception_class() -> None:
    assert ClickHouseQueryMemoryLimitExceeded.__name__ in UNDISCLOSED_QUERY_ERROR_TYPES

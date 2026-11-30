from datetime import UTC, datetime, timedelta

from django.db import migrations, transaction
from django.utils import timezone

_BATCH_SIZE = 500
_SWEEP_BUDGET_BYTES = 200 * 1024**3
_MAX_THROTTLE_FACTOR = 12


def _sweep_throttle_factor(buckets: dict | None, now: datetime) -> int:
    # Freeze the original 24-hour budget and bucket interpretation in migration history.
    cutoff = now - timedelta(hours=24)
    read_bytes = 0
    for timestamp, size in (buckets or {}).items():
        try:
            hour = datetime.fromisoformat(timestamp)
            if (hour if hour.tzinfo is not None else hour.replace(tzinfo=UTC)) >= cutoff:
                read_bytes += int(size)
        except (TypeError, ValueError):
            continue
    return max(1, min(-(-read_bytes // _SWEEP_BUDGET_BYTES), _MAX_THROTTLE_FACTOR))


def backfill_sweep_cadence(apps, schema_editor):
    ReplayScanner = apps.get_model("replay_vision", "ReplayScanner")
    now = timezone.now()
    last_pk = None
    while True:
        rows = ReplayScanner.objects.order_by("pk")
        if last_pk is not None:
            rows = rows.filter(pk__gt=last_pk)
        batch = list(
            rows.only(
                "id",
                "last_found_candidates_at",
                "fast_read_bytes_by_hour",
                "sweep_read_bytes_by_hour",
                "sweep_throttle_factor",
            )[:_BATCH_SIZE]
        )
        if not batch:
            return
        last_pk = batch[-1].pk
        changed = []
        for scanner in batch:
            # Without it every existing scanner reads as never having found anything and drops to the slowest sweep at once.
            found_at = scanner.last_found_candidates_at or now
            # Until the hourly read meter runs, a scanner over its read budget would otherwise sweep at the busy cadence.
            buckets = scanner.fast_read_bytes_by_hour
            if buckets is None:
                buckets = scanner.sweep_read_bytes_by_hour
            factor = _sweep_throttle_factor(buckets, now)
            if (found_at, factor) != (scanner.last_found_candidates_at, scanner.sweep_throttle_factor):
                scanner.last_found_candidates_at, scanner.sweep_throttle_factor = found_at, factor
                changed.append(scanner)
        # Each batch commits alone, so a scanner edit or admission waits on at most one batch's row locks.
        with transaction.atomic():
            ReplayScanner.objects.bulk_update(changed, ["last_found_candidates_at", "sweep_throttle_factor"])


class Migration(migrations.Migration):
    atomic = False

    dependencies = [
        ("replay_vision", "0150_replay_scanner_sweep_cadence"),
    ]

    operations = [
        migrations.RunPython(backfill_sweep_cadence, migrations.RunPython.noop, elidable=True),
    ]

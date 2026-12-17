"""How old the last good backup is. Read by the banner on every page and by /health."""
from django.utils import timezone

from apps.core.models import BackupRun


def last_backup_info(now=None):
    """{"age_hours": float | None}; None when no successful run has been recorded yet."""
    now = now or timezone.now()
    last = BackupRun.objects.filter(ok=True).order_by("-finished_at").only("finished_at").first()
    if last is None:
        return {"age_hours": None}
    return {"age_hours": round((now - last.finished_at).total_seconds() / 3600, 1)}

from datetime import timedelta
from urllib.parse import parse_qs, urlparse

from django.db import transaction
from django.db.models import F
from django.utils import timezone

from listings.models import Business, BusinessTrafficDaily


SOURCE_FIELDS = {
    "google": "google_views",
    "facebook": "facebook_views",
    "instagram": "instagram_views",
    "bing": "bing_views",
    "internal": "internal_views",
    "direct": "direct_unknown_views",
}
DEVICE_FIELDS = {"mobile": "mobile_views", "tablet": "tablet_views", "desktop": "desktop_views"}
BOT_MARKERS = ("bot", "crawler", "spider", "slurp", "headless", "uptimerobot", "monitoring")


def _host(value):
    try:
        return (urlparse(value).hostname or "").lower().rstrip(".")
    except ValueError:
        return ""


def classify_traffic_source(request):
    """Classify a request without retaining its referrer or query values."""
    query_source = (parse_qs(request.META.get("QUERY_STRING", "")).get("utm_source") or [""])[0].lower().strip()
    referrer = request.META.get("HTTP_REFERER", "")
    host = _host(referrer)
    source_text = f"{query_source} {host}"
    if "google" in source_text:
        return "google"
    if "facebook" in source_text or "fb.com" in source_text:
        return "facebook"
    if "instagram" in source_text:
        return "instagram"
    if "bing" in source_text:
        return "bing"
    if host == "listacross.eu" or host.endswith(".listacross.eu"):
        return "internal"
    return "direct"


def classify_device(request):
    user_agent = request.META.get("HTTP_USER_AGENT", "").lower()
    if "ipad" in user_agent or "tablet" in user_agent or ("android" in user_agent and "mobile" not in user_agent):
        return "tablet"
    if any(marker in user_agent for marker in ("mobile", "iphone", "ipod", "android")):
        return "mobile"
    return "desktop"


def is_obvious_crawler(request):
    user_agent = request.META.get("HTTP_USER_AGENT", "").lower()
    return any(marker in user_agent for marker in BOT_MARKERS)


def track_public_listing_view(business: Business, request) -> bool:
    """Increment daily and lifetime totals; tracking failure never breaks a page view."""
    if not business.is_published or is_obvious_crawler(request):
        return False
    source = SOURCE_FIELDS[classify_traffic_source(request)]
    device = DEVICE_FIELDS[classify_device(request)]
    now = timezone.now()
    try:
        with transaction.atomic():
            daily, _ = BusinessTrafficDaily.objects.get_or_create(
                business=business, date=timezone.localdate(), defaults={"total_views": 0}
            )
            increments = {"total_views": F("total_views") + 1, source: F(source) + 1, device: F(device) + 1}
            BusinessTrafficDaily.objects.filter(pk=daily.pk).update(**increments, updated_at=now)
            Business.objects.filter(pk=business.pk).update(total_views=F("total_views") + 1, last_viewed_at=now)
        return True
    except Exception:
        return False


def traffic_summary(business, *, days=30):
    """Return admin/dashboard-ready aggregate totals without exposing raw visits."""
    today = timezone.localdate()
    rows = list(business.traffic_daily.filter(date__gte=today - timedelta(days=days - 1)))
    fields = (*SOURCE_FIELDS.values(), *DEVICE_FIELDS.values())
    totals = {field: sum(getattr(row, field) for row in rows) for field in fields}
    totals["total_views"] = sum(row.total_views for row in rows)
    totals["views_today"] = sum(row.total_views for row in rows if row.date == today)
    return totals

from django.conf import settings
from django.db import models


class ImportedSource(models.Model):
    source_id = models.CharField(max_length=255, unique=True)
    source_url = models.URLField(max_length=500)
    business = models.OneToOneField("listings.Business", on_delete=models.PROTECT, related_name="one_record_source")
    imported_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    imported_at = models.DateTimeField(auto_now_add=True)
    raw_tags = models.JSONField(default=dict, blank=True)

    def __str__(self):
        return self.source_id


class ImportQueueItem(models.Model):
    """A saved review candidate, never a public listing by itself."""

    STATUS_CHOICES = [
        ("pending", "Pending review"),
        ("held", "Source review required"),
        ("skipped", "Skipped"),
        ("completed", "Imported"),
    ]
    source = models.CharField(max_length=32, default="openstreetmap")
    source_id = models.CharField(max_length=255, unique=True)
    source_url = models.URLField(max_length=500)
    name = models.CharField(max_length=255)
    city_name = models.CharField(max_length=120, blank=True)
    address = models.CharField(max_length=255, blank=True)
    country = models.ForeignKey("listings.Country", null=True, blank=True, on_delete=models.PROTECT)
    category = models.ForeignKey("listings.Category", null=True, blank=True, on_delete=models.PROTECT)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="pending", db_index=True)
    skip_reason = models.CharField(max_length=500, blank=True)
    origin_dataset = models.CharField(max_length=120, blank=True)
    source_snapshot = models.JSONField(default=dict, blank=True)
    business = models.OneToOneField("listings.Business", null=True, blank=True, on_delete=models.PROTECT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="saved_import_candidates")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("created_at", "id")
        verbose_name = "Import queue item"
        verbose_name_plural = "Import queue"

    def __str__(self):
        return self.name

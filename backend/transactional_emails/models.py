from django.db import models


class EmailTemplate(models.Model):
    """Overrides for code-registered transactional emails; delivery stays separate."""
    key = models.CharField(max_length=64, unique=True)
    subject = models.CharField(max_length=255)
    text_body = models.TextField()
    enabled = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['key']

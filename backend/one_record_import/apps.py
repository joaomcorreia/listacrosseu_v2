from django.apps import AppConfig


class OneRecordImportConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "one_record_import"
    verbose_name = "One-record imports"

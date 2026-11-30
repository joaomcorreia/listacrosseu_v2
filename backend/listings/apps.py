from django.apps import AppConfig


class ListingsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'listings'

    def ready(self):
        from .public_identity import install_public_identity_function
        install_public_identity_function()
        from . import staff_mfa_signals  # noqa: F401
        from .sitemap_refresh import register_sitemap_refresh_signals
        register_sitemap_refresh_signals()

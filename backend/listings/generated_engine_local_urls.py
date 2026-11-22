"""Only loaded by the dedicated local settings module, never normal app URLs."""
from django.urls import path
from .generated_engine_local_views import document_view, suggestion_view

urlpatterns = [path("document/", document_view), path("suggest/", suggestion_view)]

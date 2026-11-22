from django.urls import path
from .api import TemplatesView, TemplateActionView

urlpatterns = [
    path('', TemplatesView.as_view()),
    path('<str:key>/<str:action>/', TemplateActionView.as_view()),
]

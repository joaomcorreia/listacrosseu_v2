from django.urls import path
from .views import (
    PageView,
    DirectoryContentView,
    AdminDirectoryContentView,
    AdminSectionListView,
    AdminSectionUpdateView,
    AdminSectionReorderView,
    AdminAuthView,
    SectionBusinessPicksView,
    LandingPageView, AdminLandingPageView, AdminLandingWorkspaceView, AdminCategoryCreateView, CategoryHubView, AdminCategoryPageView, CountryCategoryContentView, AdminCountryCategoryPageView,
)

urlpatterns = [
    path('pages/<str:key>/', PageView.as_view(), name='page-detail'),
    path('content/directory/<str:scope>/<slug:slug>/', DirectoryContentView.as_view(), name='directory-content'),
    path('content/category-hub/<slug:slug>/', CategoryHubView.as_view(), name='category-hub'),
    path('content/country-category/<slug:country_slug>/<slug:category_slug>/', CountryCategoryContentView.as_view(), name='country-category-content'),
    path('admin/directory/<str:scope>/<slug:slug>/', AdminDirectoryContentView.as_view(), name='admin-directory-content'),
    path('admin/auth/', AdminAuthView.as_view(), name='admin-auth'),
    path('admin/pages/<str:key>/sections/', AdminSectionListView.as_view(), name='admin-sections'),
    path('admin/sections/<int:pk>/', AdminSectionUpdateView.as_view(), name='admin-section-update'),
    path('admin/pages/<str:key>/sections/reorder/', AdminSectionReorderView.as_view(), name='admin-sections-reorder'),
    path('sections/<int:section_id>/business-picks/', SectionBusinessPicksView.as_view(), name='section-business-picks'),
    path('content/landing/<slug:country_slug>/<slug:slug>/', LandingPageView.as_view(), name='landing-content'),
    path('admin/landing-pages/', AdminLandingPageView.as_view(), name='admin-landing-list'),
    path('admin/landing-pages/workspace/', AdminLandingWorkspaceView.as_view(), name='admin-landing-workspace'),
    path('admin/landing-pages/<int:pk>/', AdminLandingPageView.as_view(), name='admin-landing-detail'),
    path('admin/categories/create/', AdminCategoryCreateView.as_view(), name='admin-category-create'),
    path('admin/category-pages/', AdminCategoryPageView.as_view(), name='admin-category-pages'),
    path('admin/category-pages/<slug:slug>/', AdminCategoryPageView.as_view(), name='admin-category-page'),
    path('admin/country-category-pages/<slug:country_slug>/<slug:category_slug>/', AdminCountryCategoryPageView.as_view(), name='admin-country-category-page'),
]

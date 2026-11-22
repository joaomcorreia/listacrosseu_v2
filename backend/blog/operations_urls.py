from django.urls import path
from .operations import BlogPostsView, BlogPostImageView

urlpatterns = [
    path('', BlogPostsView.as_view(), name='operations-blog-posts'),
    path('<int:post_id>/image/', BlogPostImageView.as_view(), name='operations-blog-post-image'),
]

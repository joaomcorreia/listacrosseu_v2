"""Operations access to existing posts; image management only."""
import logging
from urllib.parse import urljoin

from django.conf import settings
from django.core.files.storage import default_storage
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import serializers
from rest_framework.generics import ListAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from .images import store_image, thumbnail_url
from .models import BlogPost

logger = logging.getLogger(__name__)


class PostImageSerializer(serializers.ModelSerializer):
    title = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()

    class Meta:
        model = BlogPost
        fields = ['id', 'slug', 'title', 'hero_image_url', 'thumbnail_url']

    def get_title(self, post):
        translations = list(post.translations.all())
        selected = next((item for item in translations if item.language == self.context.get('lang', 'en')), None)
        selected = selected or next((item for item in translations if item.language == 'en'), None)
        return (selected or translations[0]).title if translations else post.slug

    def get_thumbnail_url(self, post):
        return thumbnail_url(post.hero_image_url)


class PostPagination(PageNumberPagination):
    page_size = 24


@method_decorator(never_cache, name='dispatch')
class BlogPostsView(ListAPIView):
    permission_classes = [IsAdminUser]
    serializer_class = PostImageSerializer
    pagination_class = PostPagination

    def get_queryset(self):
        posts = BlogPost.objects.prefetch_related('translations').order_by('-created_at', '-pk')
        search = self.request.query_params.get('q', '').strip()[:200]
        if search:
            posts = posts.filter(Q(slug__icontains=search) | Q(translations__title__icontains=search)).distinct()
        if self.request.query_params.get('missing_image') == '1':
            posts = posts.filter(hero_image_url='')
        return posts

    def get_serializer_context(self):
        return {**super().get_serializer_context(), 'lang': self.request.query_params.get('lang', 'en')}


@method_decorator(never_cache, name='dispatch')
class BlogPostImageView(APIView):
    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, post_id):
        post = get_object_or_404(BlogPost, pk=post_id)
        if set(request.data) != {'image'} or len(request.FILES.getlist('image')) != 1:
            return Response({'detail': 'Provide exactly one image file; article fields cannot be edited here.'}, status=400)
        saved = []
        try:
            url, saved = store_image(request.FILES.get('image'))
            if url.startswith('/'):
                origin = settings.PUBLIC_SITE_URL or request.build_absolute_uri('/')
                url = urljoin(origin.rstrip('/') + '/', url)
            # Change only the existing image field, never translation/publication data.
            updated = BlogPost.objects.filter(pk=post.pk).update(hero_image_url=url)
            if not updated:
                raise RuntimeError('Post removed during upload')
        except serializers.ValidationError:
            raise
        except Exception as exc:
            for name in saved:
                default_storage.delete(name)
            logger.error('Blog image upload failed post_id=%s error_type=%s', post_id, type(exc).__name__)
            return Response({'detail': 'Unable to save the image. The previous image is unchanged.'}, status=503)
        post.hero_image_url = url
        return Response(PostImageSerializer(post, context={'lang': request.query_params.get('lang', 'en')}).data)

    def delete(self, request, post_id):
        post = get_object_or_404(BlogPost, pk=post_id)
        BlogPost.objects.filter(pk=post.pk).update(hero_image_url='')
        post.hero_image_url = ''
        # Retain stored originals/renditions: old article content or caches may still
        # reference them. Never delete arbitrary external/shared URLs.
        return Response(PostImageSerializer(post, context={'lang': request.query_params.get('lang', 'en')}).data)

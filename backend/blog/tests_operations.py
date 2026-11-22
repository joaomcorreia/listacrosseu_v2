from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from .models import BlogPost, BlogPostTranslation


@override_settings(PUBLIC_SITE_URL='http://testserver')
class BlogImageOperationsTests(TestCase):
    def setUp(self):
        self.media = TemporaryDirectory()
        self.addCleanup(self.media.cleanup)
        self.settings_override = override_settings(MEDIA_ROOT=self.media.name)
        self.settings_override.enable()
        self.addCleanup(self.settings_override.disable)
        self.staff = get_user_model().objects.create_user('blog-staff', is_staff=True)
        self.user = get_user_model().objects.create_user('blog-user')
        self.client = APIClient()
        self.client.force_authenticate(self.staff)
        self.post = BlogPost.objects.create(slug='unchanged-post', status='published')
        self.translation = BlogPostTranslation.objects.create(post=self.post, language='en', title='Existing article', slug='existing-article', body='<p>Keep this content.</p>', seo_title='Existing SEO')
        BlogPostTranslation.objects.create(post=self.post, language='pt', title='Artigo', slug='artigo', body='Texto')
        self.url = f'/api/operations/blog-posts/{self.post.pk}/image/'

    def image(self, color='navy', size=(2000, 1000)):
        content = BytesIO()
        Image.new('RGB', size, color).save(content, 'PNG')
        return SimpleUploadedFile('original.png', content.getvalue(), 'image/png')

    def test_list_existing_translated_posts_missing_filter_and_pagination(self):
        response = self.client.get('/api/operations/blog-posts/?lang=pt&missing_image=1')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['results'][0]['title'], 'Artigo')
        self.assertEqual(response.data['results'][0]['thumbnail_url'], '')
        self.assertIn('no-store', response['Cache-Control'])
        BlogPost.objects.bulk_create([BlogPost(slug=f'other-{i}') for i in range(26)])
        response = self.client.get('/api/operations/blog-posts/')
        self.assertEqual(response.data['count'], 27)
        self.assertEqual(len(response.data['results']), 24)
        self.assertIsNotNone(response.data['next'])

    def test_upload_replace_remove_persistence_public_urls_and_content_unchanged(self):
        original = list(BlogPostTranslation.objects.filter(post=self.post).values())
        post_before = BlogPost.objects.values().get(pk=self.post.pk)
        first = self.client.post(self.url, {'image': self.image()}, format='multipart')
        self.assertEqual(first.status_code, 200, first.data)
        url = first.data['hero_image_url']
        self.assertTrue(url.startswith('http://testserver/media/blog_images/'))
        prefix = Path(self.media.name) / url.split('/media/')[1].rsplit('/', 1)[0]
        self.assertTrue((prefix / 'original.png').exists())
        for name, bounds in [('hero.webp', (1600, 1600)), ('thumbnail.webp', (640, 480))]:
            with Image.open(prefix / name) as image:
                self.assertEqual(image.format, 'WEBP')
                self.assertLessEqual(image.width, bounds[0])
                self.assertLessEqual(image.height, bounds[1])
        public = APIClient()
        listing = public.get('/api/blog/?lang=en')
        self.assertEqual(listing.data[0]['hero_image_url'], first.data['thumbnail_url'])
        for lang, slug in [('en', 'existing-article'), ('pt', 'artigo')]:
            detail = public.get(f'/api/blog/{slug}/?lang={lang}')
            self.assertEqual(detail.status_code, 200)
            self.assertEqual(detail.data['hero_image_url'], url)
        second = self.client.post(self.url, {'image': self.image('red')}, format='multipart')
        self.assertEqual(second.status_code, 200)
        self.assertNotEqual(second.data['hero_image_url'], url)
        self.assertTrue((prefix / 'original.png').exists())
        reloaded = self.client.get('/api/operations/blog-posts/').data['results'][0]
        self.assertEqual(reloaded['hero_image_url'], second.data['hero_image_url'])
        self.assertEqual(self.client.delete(self.url).status_code, 200)
        self.post.refresh_from_db()
        self.assertEqual(self.post.hero_image_url, '')
        self.assertEqual(public.get('/api/blog/existing-article/?lang=en').data['hero_image_url'], '')
        self.assertEqual(original, list(BlogPostTranslation.objects.filter(post=self.post).values()))
        post_before['hero_image_url'] = ''
        self.assertEqual(post_before, BlogPost.objects.values().get(pk=self.post.pk))

    def test_invalid_oversized_and_extra_fields_rejected(self):
        for image in [SimpleUploadedFile('fake.jpg', b'not an image', 'image/jpeg'), SimpleUploadedFile('evil.svg', b'<svg/>', 'image/svg+xml')]:
            self.assertEqual(self.client.post(self.url, {'image': image}, format='multipart').status_code, 400)
        with patch('blog.images.MAX_BYTES', 5):
            self.assertEqual(self.client.post(self.url, {'image': self.image()}, format='multipart').status_code, 400)
        with patch('blog.images.MAX_PIXELS', 1):
            self.assertEqual(self.client.post(self.url, {'image': self.image(size=(2, 2))}, format='multipart').status_code, 400)
        self.assertEqual(self.client.post(self.url, {'image': self.image(), 'status': 'draft'}, format='multipart').status_code, 400)
        self.post.refresh_from_db()
        self.assertEqual(self.post.hero_image_url, '')
        self.assertEqual(list(Path(self.media.name).rglob('*')), [])

    def test_failed_save_preserves_existing_image_and_cleans_new_files(self):
        self.post.hero_image_url = 'https://example.test/existing.jpg'
        self.post.save(update_fields=['hero_image_url'])
        with patch('django.db.models.query.QuerySet.update', side_effect=RuntimeError('database unavailable')):
            result = self.client.post(self.url, {'image': self.image()}, format='multipart')
        self.assertEqual(result.status_code, 503)
        self.post.refresh_from_db()
        self.assertEqual(self.post.hero_image_url, 'https://example.test/existing.jpg')
        self.assertFalse(any(p.is_file() for p in Path(self.media.name).rglob('*')))

    def test_staff_only_all_methods_and_unknown_post(self):
        for user in (None, self.user):
            self.client.force_authenticate(user)
            self.assertIn(self.client.get('/api/operations/blog-posts/').status_code, (401, 403))
            self.assertIn(self.client.post(self.url, {'image': self.image()}, format='multipart').status_code, (401, 403))
            self.assertIn(self.client.delete(self.url).status_code, (401, 403))
        self.client.force_authenticate(self.staff)
        self.assertEqual(self.client.delete('/api/operations/blog-posts/999999/image/').status_code, 404)
        self.assertEqual(self.client.patch(self.url, {'title': 'Disallowed'}).status_code, 405)

    def test_session_csrf_required_for_upload_and_remove(self):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(self.staff)
        self.assertEqual(client.post(self.url, {'image': self.image()}, format='multipart').status_code, 403)
        client.get('/api/dashboard/auth/')
        csrf = client.cookies['csrftoken'].value
        self.assertEqual(client.post(self.url, {'image': self.image()}, format='multipart', HTTP_X_CSRFTOKEN=csrf).status_code, 200)
        self.assertEqual(client.delete(self.url).status_code, 403)
        self.assertEqual(client.delete(self.url, HTTP_X_CSRFTOKEN=csrf).status_code, 200)

    def test_legacy_external_url_is_preserved_until_explicit_remove(self):
        self.post.hero_image_url = 'https://example.test/existing.jpg'
        self.post.save(update_fields=['hero_image_url'])
        self.assertEqual(APIClient().get('/api/blog/?lang=en').data[0]['hero_image_url'], self.post.hero_image_url)
        with patch('blog.operations.default_storage.delete') as delete:
            self.assertEqual(self.client.delete(self.url).status_code, 200)
            delete.assert_not_called()

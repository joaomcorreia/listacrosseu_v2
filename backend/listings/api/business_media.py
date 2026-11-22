"""Owner-only V1 media catalog. Metadata changes never rewrite image references."""

from io import BytesIO
import uuid

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import transaction
from PIL import Image, ImageOps
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.media_urls import browser_media_url
from listings.models import Business
from listings.services.business_media_library import clean_name, library_items, library_state
from listings.services.website_media import validate_website_image


class DashboardBusinessMediaLibraryView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def _business(self, request, business_id):
        # This is the same verified-owner/pending-private-draft rule used by
        # the existing MicroSite image upload endpoints.
        from .dashboard import _claimed_business_for_private_editing
        return _claimed_business_for_private_editing(request, business_id)

    @staticmethod
    def _response(business):
        assets, folders = library_items(business)
        return Response({'assets': assets, 'folders': folders})

    def get(self, request, business_id):
        return self._response(self._business(request, business_id))

    @transaction.atomic
    def post(self, request, business_id):
        owned = self._business(request, business_id)
        business = Business.objects.select_for_update().get(pk=owned.pk)
        action = str(request.data.get('action') or '').strip()
        sidebar = dict(business.premium_sidebar or {})
        state = dict(library_state(business))
        assets = dict(state.get('assets') or {})
        folders = list(state.get('folders') or [])

        if action == 'upload':
            upload = request.FILES.get('image')
            error = validate_website_image(upload)
            if error:
                return Response({'detail': error}, status=status.HTTP_400_BAD_REQUEST)
            name = clean_name(upload.name)
            identity = str(uuid.uuid4())
            upload.seek(0)
            with Image.open(upload) as source:
                width, height = source.size
                if width * height > 25_000_000:
                    return Response({'detail': 'Image dimensions are too large; choose an image below 25 megapixels.'}, status=400)
                image_format = source.format
                thumbnail = ImageOps.exif_transpose(source)
                thumbnail.thumbnail((360, 360))
                thumb_bytes = BytesIO()
                if thumbnail.mode in {'RGBA', 'LA'}:
                    canvas = Image.new('RGBA', thumbnail.size, 'white')
                    canvas.alpha_composite(thumbnail.convert('RGBA'))
                    thumbnail = canvas
                thumbnail.convert('RGB').save(thumb_bytes, 'WEBP', quality=78, method=4)
            extension = {'JPEG': 'jpg', 'PNG': 'png', 'WEBP': 'webp'}[image_format]
            upload.seek(0)
            stored = default_storage.save(f'media_library/{business.id}/{identity}.{extension}', upload)
            thumb_stored = default_storage.save(f'media_library_thumbs/{business.id}/{identity}.webp', ContentFile(thumb_bytes.getvalue()))
            url = browser_media_url(default_storage.url(stored))
            assets[url] = {'display_name': name, 'folder_id': None, 'width': width, 'height': height,
                           'thumbnail_url': browser_media_url(default_storage.url(thumb_stored))}
        elif action == 'create_folder':
            name = str(request.data.get('name') or '').strip()[:80]
            if not name or any(folder.get('name', '').casefold() == name.casefold() for folder in folders):
                return Response({'detail': 'Choose a unique folder name.'}, status=400)
            folders.append({'id': str(uuid.uuid4()), 'name': name})
        elif action == 'rename_folder':
            identity = str(request.data.get('folder_id') or '')
            name = str(request.data.get('name') or '').strip()[:80]
            if not name or not any(folder.get('id') == identity for folder in folders) or any(folder.get('id') != identity and folder.get('name', '').casefold() == name.casefold() for folder in folders):
                return Response({'detail': 'Choose an existing folder and a unique name.'}, status=400)
            folders = [{**folder, 'name': name} if folder.get('id') == identity else folder for folder in folders]
        elif action in {'rename_asset', 'move_asset'}:
            identity = str(request.data.get('asset_id') or '')
            match = next((item for item in library_items(business)[0] if item['id'] == identity), None)
            if not match:
                return Response({'detail': 'Image not found in this business.'}, status=404)
            record = dict(assets.get(match['url']) or {})
            if action == 'rename_asset':
                name = str(request.data.get('name') or '').strip()[:100]
                if not name:
                    return Response({'detail': 'Enter a media name.'}, status=400)
                record['display_name'] = name
            else:
                folder_id = str(request.data.get('folder_id') or '')
                if folder_id and not any(folder.get('id') == folder_id for folder in folders):
                    return Response({'detail': 'Folder not found.'}, status=404)
                record['folder_id'] = folder_id or None
            assets[match['url']] = record
        else:
            return Response({'detail': 'Choose a valid media action.'}, status=400)

        state['assets'] = assets
        state['folders'] = folders
        sidebar['_media_library'] = state
        business.premium_sidebar = sidebar
        business.save(update_fields=['premium_sidebar'])
        return self._response(business)

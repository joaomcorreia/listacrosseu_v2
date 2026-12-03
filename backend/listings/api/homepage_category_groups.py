"""Operations configuration and public feed for homepage Category Groups."""

from django.db import transaction
from django.db.models import Prefetch
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.category_directory import public_category_counts
from listings.media_urls import browser_media_url
from listings.models import Category, HomepageCategoryGroup, HomepageCategoryGroupItem
from listings.public_querysets import public_categories
from .serializers import requested_language


MAX_HOMEPAGE_CATEGORY_GROUPS = 12
MAX_HOMEPAGE_GROUP_ITEMS = 12


def _category_parent_map(categories):
    return {category.pk: category.parent_id for category in categories}


def _is_descendant(category, parent_id, parent_map):
    category_id = category.pk if isinstance(category, Category) else int(category)
    seen = {category_id}
    cursor = parent_map.get(category_id)
    while cursor and cursor not in seen:
        if cursor == parent_id:
            return True
        seen.add(cursor)
        cursor = parent_map.get(cursor)
    return False


def _category_payload(category, language, counts):
    localized_names = category.localized_names if isinstance(category.localized_names, dict) else {}
    localized_slugs = category.localized_slugs if isinstance(category.localized_slugs, dict) else {}
    return {
        "id": category.pk,
        "name": category.name,
        "localized_name": localized_names.get(language) or category.name,
        "slug": category.slug,
        "localized_slug": localized_slugs.get(language) or category.slug,
        "business_count": counts.get(category.pk, 0),
        "image_url": browser_media_url(category.card_image.url) if category.card_image else None,
    }


def _groups_queryset(*, active_only=False):
    item_rows = HomepageCategoryGroupItem.objects.select_related("category").order_by("position", "pk")
    queryset = HomepageCategoryGroup.objects.select_related("parent_category").prefetch_related(
        Prefetch("items", queryset=item_rows, to_attr="ordered_items")
    ).order_by("position", "pk")
    return queryset.filter(active=True) if active_only else queryset


def _payload_groups(groups, language, counts, parent_map):
    result = []
    for group in groups:
        parent = group.parent_category
        if not parent.is_public or parent.visibility_mode != "normal" or parent.slug == "uncategorized":
            continue
        children = []
        for item in group.ordered_items:
            category = item.category
            if (category.is_public and category.visibility_mode == "normal"
                    and category.slug != "uncategorized"
                    and _is_descendant(category, parent.pk, parent_map)):
                children.append(_category_payload(category, language, counts))
        result.append({
            "id": group.pk,
            "position": group.position,
            "active": group.active,
            "parent": _category_payload(parent, language, counts),
            "children": children,
        })
    return result


def _matches(category, query):
    if not query:
        return True
    localized_names = category.localized_names if isinstance(category.localized_names, dict) else {}
    localized_slugs = category.localized_slugs if isinstance(category.localized_slugs, dict) else {}
    return any(query in str(value).casefold() for value in [category.name, category.slug, *localized_names.values(), *localized_slugs.values()])


@method_decorator(never_cache, name="dispatch")
class OperationsHomepageCategoryGroupsView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        language = requested_language({"request": request})
        categories = list(public_categories().select_related("parent").order_by("name", "pk"))
        by_id = {category.pk: category for category in categories}
        parent_map = _category_parent_map(categories)
        counts = public_category_counts()
        groups = list(_groups_queryset())
        configured = _payload_groups(groups, language, counts, parent_map)

        query = " ".join(str(request.query_params.get("q") or "").split())[:120].casefold()
        selected_parent_ids = {group.parent_category_id for group in groups}
        parent_ids = {category.parent_id for category in categories if category.parent_id in by_id}
        parent_matches = [
            category for category in categories
            if category.pk in parent_ids
            and category.pk not in selected_parent_ids
            and _matches(category, query)
        ][:30]

        raw_parent_id = request.query_params.get("parent_id")
        try:
            selected_parent_id = int(raw_parent_id) if raw_parent_id else None
        except (TypeError, ValueError):
            selected_parent_id = None
        children = []
        parent = by_id.get(selected_parent_id)
        if parent:
            children = [
                category for category in categories
                if category.pk != parent.pk
                and _is_descendant(category, parent.pk, parent_map)
                and _matches(category, query)
            ][:100]

        return Response({
            "groups": configured,
            "parent_matches": [_category_payload(category, language, counts) for category in parent_matches],
            "child_matches": [_category_payload(category, language, counts) for category in children],
            "max_groups": MAX_HOMEPAGE_CATEGORY_GROUPS,
            "max_items_per_group": MAX_HOMEPAGE_GROUP_ITEMS,
        })

    @transaction.atomic
    def put(self, request):
        submitted = request.data.get("groups")
        if not isinstance(submitted, list):
            return Response({"detail": "groups must be a list."}, status=400)
        if len(submitted) > MAX_HOMEPAGE_CATEGORY_GROUPS:
            return Response({"detail": f"Choose no more than {MAX_HOMEPAGE_CATEGORY_GROUPS} parent groups."}, status=400)

        parent_ids = []
        normalized = []
        for group in submitted:
            if not isinstance(group, dict) or type(group.get("parent_category_id")) is not int:
                return Response({"detail": "Each group must reference an existing parent category."}, status=400)
            parent_id = group["parent_category_id"]
            child_ids = group.get("category_ids", [])
            active = group.get("active", True)
            if (parent_id <= 0 or not isinstance(child_ids, list)
                    or any(type(value) is not int or value <= 0 for value in child_ids)
                    or type(active) is not bool):
                return Response({"detail": "Group categories, child IDs or active state are invalid."}, status=400)
            if len(child_ids) > MAX_HOMEPAGE_GROUP_ITEMS:
                return Response({"detail": f"Choose no more than {MAX_HOMEPAGE_GROUP_ITEMS} subcategories per group."}, status=400)
            if len(child_ids) != len(set(child_ids)):
                return Response({"detail": "A subcategory can only appear once within a group."}, status=400)
            if parent_id in parent_ids:
                return Response({"detail": "A parent category can only be selected once."}, status=400)
            parent_ids.append(parent_id)
            normalized.append((parent_id, child_ids, active))

        categories = list(public_categories().select_related("parent"))
        by_id = {category.pk: category for category in categories}
        parent_map = _category_parent_map(categories)
        valid_parent_ids = {category.parent_id for category in categories if category.parent_id in by_id}
        for parent_id, child_ids, _active in normalized:
            parent = by_id.get(parent_id)
            if (not parent or parent_id not in valid_parent_ids or parent.slug == "uncategorized"):
                return Response({"detail": "Select an existing public parent category with public descendants."}, status=400)
            if any(child_id not in by_id or not _is_descendant(child_id, parent_id, parent_map) for child_id in child_ids):
                return Response({"detail": "Every selected subcategory must be a public descendant of its selected parent."}, status=400)

        existing_groups = list(HomepageCategoryGroup.objects.select_for_update().order_by("pk"))
        existing_by_parent = {group.parent_category_id: group for group in existing_groups}
        kept_ids = []
        for position, (parent_id, child_ids, active) in enumerate(normalized, start=1):
            group = existing_by_parent.get(parent_id)
            if group:
                group.position = position
                group.active = active
                group.save(update_fields=["position", "active"])
            else:
                group = HomepageCategoryGroup.objects.create(parent_category_id=parent_id, position=position, active=active)
            kept_ids.append(group.pk)

            current_items = {item.category_id: item for item in group.items.all()}
            for item_position, category_id in enumerate(child_ids, start=1):
                item = current_items.get(category_id)
                if item:
                    if item.position != item_position:
                        item.position = item_position
                        item.save(update_fields=["position"])
                else:
                    HomepageCategoryGroupItem.objects.create(group=group, category_id=category_id, position=item_position)
            group.items.exclude(category_id__in=child_ids).delete()

        HomepageCategoryGroup.objects.exclude(pk__in=kept_ids).delete()
        return self.get(request)


@method_decorator(never_cache, name="dispatch")
class HomepageCategoryGroupsView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        language = requested_language({"request": request})
        categories = list(public_categories().select_related("parent").order_by("pk"))
        counts = public_category_counts()
        parent_map = _category_parent_map(categories)
        groups = list(_groups_queryset(active_only=True))
        return Response({"groups": _payload_groups(groups, language, counts, parent_map)})

import re
import unicodedata

from django.db import migrations


CAFE_ALIASES = ["Cafe", "Cafés", "Coffee shop", "Cafés & Coffee"]


def normalize(value):
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(char for char in value if not unicodedata.combining(char))
    return re.sub(r"[^\w]+", " ", value.casefold()).strip()


def consolidate_cafe_categories(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    CategoryAlias = apps.get_model("listings", "CategoryAlias")
    Business = apps.get_model("listings", "Business")

    canonical = Category.objects.filter(slug="cafe").first()
    if canonical is None:
        return

    duplicates = Category.objects.filter(slug__in=["caf", "caf-s-coffee"])
    Business.objects.filter(category_id__in=duplicates.values("id")).update(category_id=canonical.id)
    duplicates.update(is_public=False)

    for term in CAFE_ALIASES:
        normalized = normalize(term)
        if not normalized:
            continue
        alias = CategoryAlias.objects.filter(normalized_term=normalized).first()
        if alias is None:
            CategoryAlias.objects.create(category=canonical, term=term, normalized_term=normalized)
        elif alias.category_id == canonical.id:
            alias.term = term
            alias.save(update_fields=["term"])


def reverse_consolidation(apps, schema_editor):
    # Do not move businesses back or reactivate legacy categories. Once the
    # canonical category is used, reversing would risk undoing later edits.
    return


class Migration(migrations.Migration):
    dependencies = [("listings", "0020_categoryalias")]

    operations = [migrations.RunPython(consolidate_cafe_categories, reverse_consolidation)]

from django.core.management.base import BaseCommand

from listings.category_suggestions import add_category_alias, rename_canonical_category
from listings.models import Category


class Command(BaseCommand):
    help = "Normalize the local Translation Services fixture in place."

    def handle(self, *args, **options):
        category = Category.objects.filter(slug__in=("translation-services", "translations-services")).first()
        if category is None:
            category = Category.objects.filter(name__iexact="Translations Services").first()
        if category is None:
            category = Category.objects.create(name="Translation Services", slug="translation-services", is_public=True)
        else:
            rename_canonical_category(category=category, name="Translation Services", slug="translation-services")
        for alias in ("translations-services", "translations"):
            add_category_alias(category=category, term=alias)
        self.stdout.write(self.style.SUCCESS(f"Translation Services category {category.id} normalized; aliases preserved."))

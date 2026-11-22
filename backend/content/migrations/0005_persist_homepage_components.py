from django.db import migrations


COMPONENTS = (
    ("homepage_explore_country", "homepage_explore_country", "homepage_explore_country", "Explore by Country"),
    ("homepage_popular_categories", "homepage_popular_categories", "homepage_popular_categories", "Popular Categories"),
    ("homepage_claimed_businesses", "homepage_claimed_businesses", "homepage_claimed_businesses", "Claimed Businesses"),
)


def persist_homepage_components(apps, schema_editor):
    Page = apps.get_model("content", "Page")
    Section = apps.get_model("content", "Section")
    page = Page.objects.filter(key="home").first()
    if not page:
        return

    missing = [item for item in COMPONENTS if not Section.objects.filter(page=page, key=item[0]).exists()]
    if not missing:
        return

    # The former public renderer injected these three components immediately
    # after the first active CMS section. Insert their persistent records at
    # that same boundary while retaining every existing record.
    first = Section.objects.filter(page=page, active=True).order_by("order", "id").first()
    anchor = first.order if first else -1
    for section in Section.objects.filter(page=page, order__gt=anchor).order_by("-order", "-id"):
        section.order += len(missing)
        section.save(update_fields=["order"])

    for offset, (key, section_key, section_type, title) in enumerate(missing, start=1):
        Section.objects.create(
            page=page,
            key=key,
            type=section_type,
            order=anchor + offset,
            active=True,
            title=title,
        )


class Migration(migrations.Migration):
    dependencies = [("content", "0004_landingpage")]
    operations = [migrations.RunPython(persist_homepage_components, migrations.RunPython.noop)]

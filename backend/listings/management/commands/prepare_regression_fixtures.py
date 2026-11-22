from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.utils.text import slugify

from listings.claim_flow import DEFAULT_VISIBILITY
from listings.models import Business, BusinessClaimRequest, BusinessPhysicalLocation, BusinessServiceArea, Category, City, Country


class Command(BaseCommand):
    help = "Create idempotent, fictional local regression businesses (never for production)."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Refusing to create fixtures outside DEBUG; use local development settings.")

        country = Country.objects.filter(code__iexact="be").first() or Country.objects.filter(slug="belgium").first()
        city = City.objects.filter(country=country, slug="antwerp").first() if country else None
        category = Category.objects.filter(slug__in=("restaurant", "cafe")).order_by("slug").first()
        if not country or not city or not category:
            raise CommandError("Required local Belgium/Antwerp/Restaurant canonical records are missing.")

        extra = list(Category.objects.exclude(pk=category.pk).order_by("id")[:2])
        user_model = get_user_model()
        user, _ = user_model.objects.get_or_create(username="listacrosseu-regression")
        user.email = "listacrosseu-regression@example.invalid"
        user.set_password("RegressionOnly2026!")
        user.save(update_fields=["email", "password"])

        shared = {
            "country": country,
            "city": city,
            "category": category,
            "is_published": True,
            "address_line1": "1 Fictional Test Street",
            "postal_code": "2000",
            "description": "A fictional ListAcrossEU regression fixture for local testing.",
            "business_contact_email": "fixture@example.invalid",
        }
        definitions = [
            ("Free Regression Fixture", "free", "free"),
            ("Claimed Published Regression Fixture", "claimed", "claimed-published"),
            ("Claimed Draft Regression Fixture", "claimed", "claimed-draft"),
            ("Premium Regression Fixture", "premium", "premium"),
            ("Complete MicroSite Regression Fixture", "claimed", "complete"),
            ("Sparse MicroSite Regression Fixture", "claimed", "sparse"),
            ("Multi Category Regression Fixture", "free", "multi-category"),
            ("Location Source Regression Fixture", "free", "location"),
        ]
        created = []
        for name, tier, kind in definitions:
            target_country = Country.objects.filter(code__iexact="nl").first() if kind == "location" else country
            target_city = City.objects.filter(country=target_country, slug="tilburg").first() if kind == "location" and target_country else city
            if not target_city:
                target_country = country
                target_city = city
            business, _ = Business.objects.get_or_create(
                slug=slugify(name), defaults={**shared, "name": name, "tier": tier, "city": target_city}
            )
            business.name = name
            business.tier = tier
            business.is_published = True
            business.country = target_country
            business.city = target_city
            business.category = category
            business.description = shared["description"]
            business.address_line1 = shared["address_line1"]
            business.postal_code = shared["postal_code"]
            if kind == "premium":
                business.premium_sidebar = {"_website": {"template_id": "classic-business", "status": "draft", "website_slug": business.slug}}
            business.save()
            if kind == "multi-category":
                business.additional_categories.set(extra)
            else:
                business.additional_categories.clear()

            if kind in {"claimed-published", "claimed-draft", "complete", "sparse"}:
                published = None
                draft = {
                    "name": name,
                    "description": shared["description"],
                    "section_1_title": "About this fixture" if kind != "sparse" else "",
                    "description_2": "Fictional services for deterministic local regression testing." if kind in {"complete", "claimed-published"} else "",
                    "section_2_title": "What We Do" if kind in {"complete", "claimed-published"} else "",
                    "description_3": "Fictional reasons to choose this fixture." if kind in {"complete", "claimed-published"} else "",
                    "section_3_title": "Why Choose Us" if kind in {"complete", "claimed-published"} else "",
                    "address_line1": shared["address_line1"],
                    "postal_code": shared["postal_code"],
                    "phone": "+32 2 000 0000",
                    "contact_email": "fixture@example.invalid",
                    "website": "",
                    "languages": [],
                    "gallery_images": ["/images/eu-map-default-background.png"] if kind in {"complete", "claimed-published"} else [],
                    "visibility": dict(DEFAULT_VISIBILITY),
                }
                if kind != "claimed-draft":
                    published = dict(draft)
                sidebar = dict(business.premium_sidebar or {})
                sidebar["_claimed_listing"] = {"draft": draft, "published": published, "status": "published" if published else "draft"}
                business.premium_sidebar = sidebar
                business.tier = "claimed"
                business.save(update_fields=["premium_sidebar", "tier"])
                claim, _ = BusinessClaimRequest.objects.get_or_create(
                    listing=business,
                    email=user.email,
                    defaults={"name": user.username, "business_name": name, "business_address": shared["address_line1"], "business_post_code": shared["postal_code"]},
                )
                claim.status = "verified" if published else "pending"
                claim.save(update_fields=["status"])
            else:
                # Keep the free/category/location fixtures reachable through
                # the real dashboard ownership path without changing their
                # public tier or renderer.
                claim, _ = BusinessClaimRequest.objects.get_or_create(
                    listing=business,
                    email=user.email,
                    defaults={"name": user.username, "business_name": name, "business_address": shared["address_line1"], "business_post_code": shared["postal_code"]},
                )
                claim.status = "verified"
                claim.save(update_fields=["status"])
            created.append(f"{business.id}:{name}")
        grid_groups = [
            ("at", "graz", 1),
            ("dk", "copenhagen", 2),
            ("nl", "amsterdam", 3),
            ("fr", "paris", 4),
            ("de", "berlin", 5),
            ("es", "madrid", 6),
            ("fi", "helsinki", 11),
        ]
        for country_code, city_slug, count in grid_groups:
            grid_country = Country.objects.filter(code__iexact=country_code).first()
            grid_city = City.objects.filter(country=grid_country, slug=city_slug).first() if grid_country else None
            if not grid_country or not grid_city:
                continue
            for index in range(1, count + 1):
                grid_name = f"Claimed Grid {count}-{index} Demo"
                grid_business, _ = Business.objects.get_or_create(
                    slug=slugify(grid_name),
                    defaults={**shared, "name": grid_name, "tier": "claimed", "city": grid_city, "country": grid_country},
                )
                grid_business.name = grid_name
                grid_business.tier = "claimed"
                grid_business.is_published = True
                grid_business.country = grid_country
                grid_business.city = grid_city
                grid_business.category = category
                grid_business.description = f"Fictional local claimed-card grid fixture {count}-{index}."
                grid_business.premium_sidebar = {
                    "_claimed_listing": {
                        "draft": {"name": grid_name, "description": grid_business.description},
                        "published": {"name": grid_name, "description": grid_business.description},
                        "status": "published",
                    }
                }
                grid_business.save()
                grid_claim, _ = BusinessClaimRequest.objects.get_or_create(
                    listing=grid_business,
                    email=user.email,
                    defaults={"name": user.username, "business_name": grid_name, "business_address": shared["address_line1"], "business_post_code": shared["postal_code"]},
                )
                grid_claim.status = "verified"
                grid_claim.save(update_fields=["status"])
                created.append(f"{grid_business.id}:{grid_name}")

        # This fixture exercises one Business identity across a main location,
        # a physical branch, and service geographies. It is intentionally
        # fictional and only created by this DEBUG-only command.
        spain = Country.objects.filter(code__iexact="es").first()
        portugal = Country.objects.filter(code__iexact="pt").first()
        valencia = City.objects.filter(country=spain, slug="valencia").first() if spain else None
        madrid = City.objects.filter(country=spain, slug="madrid").first() if spain else None
        barcelona = City.objects.filter(country=spain, slug="barcelona").first() if spain else None
        if spain and portugal and valencia and madrid and barcelona:
            multi_name = "Multi Location Regression Business"
            multi_business, _ = Business.objects.get_or_create(
                slug=slugify(multi_name),
                defaults={**shared, "name": multi_name, "tier": "free", "country": spain, "city": valencia},
            )
            multi_business.name = multi_name
            multi_business.tier = "free"
            multi_business.is_published = True
            multi_business.country = spain
            multi_business.city = valencia
            multi_business.category = category
            multi_business.address_line1 = "1 Fictional Orange Street"
            multi_business.postal_code = "46001"
            multi_business.description = "A fictional local multi-location regression fixture."
            multi_business.save()
            BusinessPhysicalLocation.objects.update_or_create(
                business=multi_business, city=madrid, address="22 Fictional Branch Avenue",
                defaults={"country": spain, "label": "Branch", "postal_code": "28001", "phone": "+34 000 000 000"},
            )
            BusinessServiceArea.objects.update_or_create(
                business=multi_business, city=barcelona,
                defaults={"country": spain, "label": "Barcelona service area"},
            )
            BusinessServiceArea.objects.update_or_create(
                business=multi_business, country=portugal, city=None,
                defaults={"label": "Portugal service area"},
            )
            # Keep the fictional prototype reachable through the real dashboard
            # ownership path, just like the other regression fixtures.
            multi_claim, _ = BusinessClaimRequest.objects.get_or_create(
                listing=multi_business,
                email=user.email,
                defaults={
                    "name": user.username,
                    "business_name": multi_name,
                    "business_address": multi_business.address_line1,
                    "business_post_code": multi_business.postal_code,
                },
            )
            multi_claim.status = "verified"
            multi_claim.save(update_fields=["status"])
            created.append(f"{multi_business.id}:{multi_name}")
        self.stdout.write(self.style.SUCCESS("Prepared local regression fixtures:"))
        self.stdout.write("\n".join(created))
        self.stdout.write("Login: listacrosseu-regression / RegressionOnly2026!")

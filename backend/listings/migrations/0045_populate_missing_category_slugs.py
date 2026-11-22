from django.db import migrations


LANGUAGES = ("en", "pt", "nl", "fr", "de", "es")


# Stable category slugs are used as identifiers intentionally.  This data
# migration only fills absent language keys; it never renames a populated URL.
LOCALIZED_SLUGS = {
    "construction-company": {
        "en": "construction-company",
        "pt": "empresa-de-construcao",
        "nl": "bouwonderneming",
        "fr": "societe-de-construction",
        "de": "baugesellschaft",
        "es": "empresa-de-construccion",
    },
    "contractor": {
        "en": "contractor",
        "pt": "empreiteiro",
        "nl": "aannemer",
        "fr": "entrepreneur-en-construction",
        "de": "bauunternehmer",
        "es": "contratista",
    },
    "glazier": {
        "en": "glazier",
        "pt": "vidraceiro",
        "nl": "glazenmaker",
        "fr": "vitrier",
        "de": "glaser",
        "es": "cristalero",
    },
    "tiler": {
        "en": "tiler",
        "pt": "ladrilhador",
        "nl": "tegelzetter",
        "fr": "carreleur",
        "de": "fliesenleger",
        "es": "alicatador",
    },
    "plasterer": {
        "en": "plasterer",
        "pt": "estucador",
        "nl": "stukadoor",
        "fr": "platrier",
        "de": "stuckateur",
        "es": "yesero",
    },
    "building-materials-supplier": {
        "en": "building-materials-supplier",
        "pt": "fornecedor-de-materiais-de-construcao",
        "nl": "bouwmaterialenleverancier",
        "fr": "fournisseur-de-materiaux-de-construction",
        "de": "baustoffhandel",
        "es": "proveedor-de-materiales-de-construccion",
    },
    "hardware-store": {
        "en": "hardware-store",
        "pt": "loja-de-ferragens",
        "nl": "doe-het-zelfzaak",
        "fr": "quincaillerie",
        "de": "baumarkt",
        "es": "ferreteria",
    },
    "renovation-services": {
        "en": "renovation-services",
        "pt": "servicos-de-renovacao",
        "nl": "renovatiediensten",
        "fr": "services-de-renovation",
        "de": "renovierungsdienste",
        "es": "servicios-de-renovacion",
    },
    "plumbing-supplies": {
        "en": "plumbing-supplies",
        "pt": "materiais-de-canalizacao",
        "nl": "sanitair-en-loodgietersbenodigdheden",
        "fr": "fournitures-de-plomberie",
        "de": "sanitarbedarf",
        "es": "suministros-de-fontaneria",
    },
    "electrical-supplies": {
        "en": "electrical-supplies",
        "pt": "materiais-eletricos",
        "nl": "elektrische-benodigdheden",
        "fr": "fournitures-electriques",
        "de": "elektrobedarf",
        "es": "suministros-electricos",
    },
    "technology-software": {
        "en": "technology-software",
        "pt": "tecnologia-e-software",
        "nl": "technologie-en-software",
        "fr": "technologie-et-logiciels",
        "de": "technologie-und-software",
        "es": "tecnologia-y-software",
    },
    "food-hospitality": {
        "en": "food-hospitality",
        "pt": "alimentacao-e-hotelaria",
        "nl": "voeding-en-horeca",
        "fr": "alimentation-et-hotellerie",
        "de": "gastronomie-und-hotellerie",
        "es": "alimentacion-y-hosteleria",
    },
    "retail-e-commerce": {
        "en": "retail-e-commerce",
        "pt": "retalho-e-comercio-eletronico",
        "nl": "detailhandel-en-e-commerce",
        "fr": "commerce-de-detail-et-e-commerce",
        "de": "einzelhandel-und-e-commerce",
        "es": "comercio-minorista-y-comercio-electronico",
    },
    "construction-trades": {
        "en": "construction-trades",
        "pt": "construcao-e-oficios",
        "nl": "bouw-en-vakbedrijven",
        "fr": "construction-et-metiers",
        "de": "bau-und-handwerk",
        "es": "construccion-y-oficios",
    },
    "professional-services": {
        "en": "professional-services",
        "pt": "servicos-profissionais",
        "nl": "professionele-diensten",
        "fr": "services-professionnels",
        "de": "professionelle-dienstleistungen",
        "es": "servicios-profesionales",
    },
    "transport-logistics": {
        "en": "transport-logistics",
        "pt": "transporte-logistica",
        "nl": "transport-logistiek",
        "fr": "transport-logistique",
        "de": "transport-logistik",
        "es": "transporte-logistica",
    },
    "health-wellness": {
        "en": "health-wellness",
        "pt": "saude-bem-estar",
        "nl": "gezondheid-wellness",
        "fr": "sante-bien-etre",
        "de": "gesundheit-wellness",
        "es": "salud-bienestar",
    },
    "beauty-personal-care": {
        "en": "beauty-personal-care",
        "pt": "beleza-cuidados-pessoais",
        "nl": "schoonheid-persoonlijke-verzorging",
        "fr": "beaute-soins-personnels",
        "de": "schoenheit-koerperpflege",
        "es": "belleza-cuidado-personal",
    },
    "education-training": {
        "en": "education-training",
        "pt": "educacao-formacao",
        "nl": "onderwijs-opleiding",
        "fr": "education-formation",
        "de": "bildung-ausbildung",
        "es": "educacion-formacion",
    },
    "finance-insurance": {
        "en": "finance-insurance",
        "pt": "financas-seguros",
        "nl": "financien-verzekeringen",
        "fr": "finance-assurance",
        "de": "finanzen-versicherungen",
        "es": "finanzas-seguros",
    },
    "legal-accounting": {
        "en": "legal-accounting",
        "pt": "servicos-juridicos-e-contabilidade",
        "nl": "juridische-diensten-en-boekhouding",
        "fr": "services-juridiques-et-comptabilite",
        "de": "rechtsdienstleistungen-und-buchhaltung",
        "es": "servicios-juridicos-y-contabilidad",
    },
    "property-real-estate": {
        "en": "property-real-estate",
        "pt": "imobiliario",
        "nl": "vastgoed",
        "fr": "immobilier",
        "de": "immobilien",
        "es": "inmobiliario",
    },
    "tourism-leisure": {
        "en": "tourism-leisure",
        "pt": "turismo-lazer",
        "nl": "toerisme-vrije-tijd",
        "fr": "tourisme-loisirs",
        "de": "tourismus-freizeit",
        "es": "turismo-ocio",
    },
    "arts-media-events": {
        "en": "arts-media-events",
        "pt": "artes-media-eventos",
        "nl": "kunst-media-evenementen",
        "fr": "arts-medias-evenements",
        "de": "kunst-medien-veranstaltungen",
        "es": "artes-medios-eventos",
    },
    "sports-recreation": {
        "en": "sports-recreation",
        "pt": "desporto-recreacao",
        "nl": "sport-recreatie",
        "fr": "sports-loisirs",
        "de": "sport-freizeit",
        "es": "deportes-recreacion",
    },
    "manufacturing": {
        "en": "manufacturing",
        "pt": "industria-transformadora",
        "nl": "maakindustrie",
        "fr": "industrie-manufacturiere",
        "de": "verarbeitendes-gewerbe",
        "es": "industria-manufacturera",
    },
    "agriculture": {
        "en": "agriculture",
        "pt": "agricultura",
        "nl": "landbouw",
        "fr": "agriculture",
        "de": "landwirtschaft",
        "es": "agricultura",
    },
    "repair-maintenance": {
        "en": "repair-maintenance",
        "pt": "reparacao-manutencao",
        "nl": "reparatie-onderhoud",
        "fr": "reparation-maintenance",
        "de": "reparatur-wartung",
        "es": "reparacion-mantenimiento",
    },
    "industrial-b2b-services": {
        "en": "industrial-b2b-services",
        "pt": "servicos-industriais-b2b",
        "nl": "industriele-b2b-diensten",
        "fr": "services-industriels-b2b",
        "de": "industrielle-b2b-dienstleistungen",
        "es": "servicios-industriales-b2b",
    },
    "community-nonprofit": {
        "en": "community-nonprofit",
        "pt": "comunidade-sem-fins-lucrativos",
        "nl": "gemeenschap-non-profit",
        "fr": "communaute-sans-but-lucratif",
        "de": "gemeinschaft-und-gemeinnuetzig",
        "es": "comunidad-sin-fines-de-lucro",
    },
    "game-development": {
        "en": "game-development",
        "pt": "desenvolvimento-de-jogos",
        "nl": "gameontwikkeling",
        "fr": "developpement-de-jeux",
        "de": "spielentwicklung",
        "es": "desarrollo-de-videojuegos",
    },
}


def populate_missing_slugs(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    public_categories = list(Category.objects.filter(is_public=True))

    # Validate the complete post-update values before changing any rows. This
    # catches collisions with existing values and between new values.
    for language in LANGUAGES:
        seen = {}
        for category in public_categories:
            values = dict(category.localized_slugs or {})
            value = values.get(language)
            if not value and category.slug in LOCALIZED_SLUGS:
                value = LOCALIZED_SLUGS[category.slug][language]
            if not value:
                continue
            previous = seen.get(value)
            if previous and previous != category.slug:
                raise RuntimeError(f"Duplicate localized category slug for {language}: {value}")
            seen[value] = category.slug

    for slug, additions in LOCALIZED_SLUGS.items():
        category = Category.objects.filter(is_public=True, slug=slug).first()
        if not category:
            continue
        values = dict(category.localized_slugs or {})
        changed = False
        for language in LANGUAGES:
            if not values.get(language) and additions.get(language):
                values[language] = additions[language]
                changed = True
        if changed:
            category.localized_slugs = values
            category.save(update_fields=["localized_slugs"])


class Migration(migrations.Migration):
    dependencies = [("listings", "0044_geonames_city_catalog_and_category_references")]

    operations = [migrations.RunPython(populate_missing_slugs, migrations.RunPython.noop)]

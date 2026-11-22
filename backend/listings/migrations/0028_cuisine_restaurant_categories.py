import re
import unicodedata

from django.db import migrations
from django.utils.text import slugify


LANGUAGES = ("en", "pt", "nl", "fr", "de", "es")

# Existing plural records are intentionally reused rather than duplicated.
CUISINES = {
    "portuguese-restaurant": ("Portuguese Restaurant", "Restaurante Português", "Portugees restaurant", "Restaurant portugais", "Portugiesisches Restaurant", "Restaurante portugués"),
    "indian-restaurant": ("Indian Restaurant", "Restaurante Indiano", "Indiaas restaurant", "Restaurant indien", "Indisches Restaurant", "Restaurante indio"),
    "chinese-restaurant": ("Chinese Restaurant", "Restaurante Chinês", "Chinees restaurant", "Restaurant chinois", "Chinesisches Restaurant", "Restaurante chino"),
    "italian-restaurants": ("Italian Restaurant", "Restaurante Italiano", "Italiaans restaurant", "Restaurant italien", "Italienisches Restaurant", "Restaurante italiano"),
    "spanish-restaurant": ("Spanish Restaurant", "Restaurante Espanhol", "Spaans restaurant", "Restaurant espagnol", "Spanisches Restaurant", "Restaurante español"),
    "french-restaurants": ("French Restaurant", "Restaurante Francês", "Frans restaurant", "Restaurant français", "Französisches Restaurant", "Restaurante francés"),
    "greek-restaurant": ("Greek Restaurant", "Restaurante Grego", "Grieks restaurant", "Restaurant grec", "Griechisches Restaurant", "Restaurante griego"),
    "turkish-restaurant": ("Turkish Restaurant", "Restaurante Turco", "Turks restaurant", "Restaurant turc", "Türkisches Restaurant", "Restaurante turco"),
    "japanese-restaurant": ("Japanese Restaurant", "Restaurante Japonês", "Japans restaurant", "Restaurant japonais", "Japanisches Restaurant", "Restaurante japonés"),
    "thai-restaurant": ("Thai Restaurant", "Restaurante Tailandês", "Thais restaurant", "Restaurant thaïlandais", "Thailändisches Restaurant", "Restaurante tailandés"),
    "vietnamese-restaurant": ("Vietnamese Restaurant", "Restaurante Vietnamita", "Vietnamees restaurant", "Restaurant vietnamien", "Vietnamesisches Restaurant", "Restaurante vietnamita"),
    "korean-restaurant": ("Korean Restaurant", "Restaurante Coreano", "Koreaans restaurant", "Restaurant coréen", "Koreanisches Restaurant", "Restaurante coreano"),
    "mexican-restaurant": ("Mexican Restaurant", "Restaurante Mexicano", "Mexicaans restaurant", "Restaurant mexicain", "Mexikanisches Restaurant", "Restaurante mexicano"),
    "brazilian-restaurant": ("Brazilian Restaurant", "Restaurante Brasileiro", "Braziliaans restaurant", "Restaurant brésilien", "Brasilianisches Restaurant", "Restaurante brasileño"),
    "moroccan-restaurant": ("Moroccan Restaurant", "Restaurante Marroquino", "Marokkaans restaurant", "Restaurant marocain", "Marokkanisches Restaurant", "Restaurante marroquí"),
    "lebanese-restaurant": ("Lebanese Restaurant", "Restaurante Libanês", "Libanees restaurant", "Restaurant libanais", "Libanesisches Restaurant", "Restaurante libanés"),
    "middle-eastern-restaurant": ("Middle Eastern Restaurant", "Restaurante do Médio Oriente", "Midden-Oosters restaurant", "Restaurant du Moyen-Orient", "Restaurant aus dem Nahen Osten", "Restaurante de Oriente Medio"),
    "mediterranean-restaurant": ("Mediterranean Restaurant", "Restaurante Mediterrânico", "Mediterraan restaurant", "Restaurant méditerranéen", "Mediterranes Restaurant", "Restaurante mediterráneo"),
    "african-restaurant": ("African Restaurant", "Restaurante Africano", "Afrikaans restaurant", "Restaurant africain", "Afrikanisches Restaurant", "Restaurante africano"),
    "international-restaurant": ("International Restaurant", "Restaurante Internacional", "Internationaal restaurant", "Restaurant international", "Internationales Restaurant", "Restaurante internacional"),
}

ALIASES = {
    "indian-restaurant": ("indian food", "indian cuisine", "comida indiana", "cozinha indiana", "indiaas eten", "cuisine indienne", "indische küche", "indische kueche", "comida india"),
    "portuguese-restaurant": ("portuguese food", "comida portuguesa", "portugese keuken", "cuisine portugaise", "portugiesische küche", "cocina portuguesa"),
    "chinese-restaurant": ("chinese food", "comida chinesa", "chinees eten", "cuisine chinoise", "chinesische küche", "comida china"),
    "spanish-restaurant": ("spanish food", "comida espanhola", "spaans eten", "cuisine espagnole", "spanische küche", "comida española"),
    "greek-restaurant": ("greek food", "comida grega", "grieks eten", "cuisine grecque", "griechische küche", "comida griega"),
    "turkish-restaurant": ("turkish food", "comida turca", "turks eten", "cuisine turque", "türkische küche", "comida turca"),
    "japanese-restaurant": ("japanese food", "comida japonesa", "japans eten", "cuisine japonaise", "japanische küche", "comida japonesa"),
    "thai-restaurant": ("thai food", "comida tailandesa", "thais eten", "cuisine thaïlandaise", "thailändische küche", "comida tailandesa"),
    "brazilian-restaurant": ("brazilian food", "comida brasileira", "braziliaans eten", "cuisine brésilienne", "brasilianische küche", "comida brasileña"),
    "mediterranean-restaurant": ("mediterranean food", "comida mediterrânica", "mediterraan eten", "cuisine méditerranéenne", "mediterrane küche", "comida mediterránea"),
}


def normalize(value):
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(char for char in value if not unicodedata.combining(char))
    return re.sub(r"[^\w]+", " ", value.casefold()).strip()


def populate(apps, schema_editor):
    Category = apps.get_model("listings", "Category")
    CategoryAlias = apps.get_model("listings", "CategoryAlias")

    categories = {}
    for slug, values in CUISINES.items():
        category = Category.objects.filter(slug=slug).first()
        if not category:
            category = Category.objects.create(name=values[0], slug=slug, is_public=True)
        elif not category.is_public:
            category.is_public = True
        category.localized_names = dict(zip(LANGUAGES, values))
        category.localized_slugs = dict(zip(LANGUAGES, (slugify(value) for value in values)))
        category.save(update_fields=["is_public", "localized_names", "localized_slugs"])
        categories[slug] = category

    for slug, terms in ALIASES.items():
        category = categories[slug]
        for term in terms:
            normalized = normalize(term)
            if normalized and not CategoryAlias.objects.filter(normalized_term=normalized).exists():
                CategoryAlias.objects.create(category=category, term=term, normalized_term=normalized)


class Migration(migrations.Migration):
    dependencies = [("listings", "0027_localize_legal_services")]
    operations = [migrations.RunPython(populate, migrations.RunPython.noop)]

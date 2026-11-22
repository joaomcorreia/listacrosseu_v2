import re
import unicodedata

from django.db import migrations
from django.utils.text import slugify


LANGUAGES = ("en", "pt", "nl", "fr", "de", "es")

COUNTRIES = {
    "at": ("Austria", "Aústria", "Oostenrijk", "Autriche", "Österreich", "Austria"),
    "be": ("Belgium", "Bélgica", "België", "Belgique", "Belgien", "Bélgica"),
    "bg": ("Bulgaria", "Bulgária", "Bulgarije", "Bulgarie", "Bulgarien", "Bulgaria"),
    "hr": ("Croatia", "Croácia", "Kroatië", "Croatie", "Kroatien", "Croacia"),
    "cy": ("Cyprus", "Chipre", "Cyprus", "Chypre", "Zypern", "Chipre"),
    "cz": ("Czech Republic", "República Checa", "Tsjechië", "République tchèque", "Tschechien", "República Checa"),
    "dk": ("Denmark", "Dinamarca", "Denemarken", "Danemark", "Dänemark", "Dinamarca"),
    "ee": ("Estonia", "Estónia", "Estland", "Estonie", "Estland", "Estonia"),
    "fi": ("Finland", "Finlândia", "Finland", "Finlande", "Finnland", "Finlandia"),
    "fr": ("France", "França", "Frankrijk", "France", "Frankreich", "Francia"),
    "de": ("Germany", "Alemanha", "Duitsland", "Allemagne", "Deutschland", "Alemania"),
    "gr": ("Greece", "Grécia", "Griekenland", "Grèce", "Griechenland", "Grecia"),
    "hu": ("Hungary", "Hungria", "Hongarije", "Hongrie", "Ungarn", "Hungría"),
    "ie": ("Ireland", "Irlanda", "Ierland", "Irlande", "Irland", "Irlanda"),
    "it": ("Italy", "Itália", "Italië", "Italie", "Italien", "Italia"),
    "lv": ("Latvia", "Letónia", "Letland", "Lettonie", "Lettland", "Letonia"),
    "lt": ("Lithuania", "Lituânia", "Litouwen", "Lituanie", "Litauen", "Lituania"),
    "lu": ("Luxembourg", "Luxemburgo", "Luxemburg", "Luxembourg", "Luxemburg", "Luxemburgo"),
    "mt": ("Malta", "Malta", "Malta", "Malte", "Malta", "Malta"),
    "nl": ("Netherlands", "Países Baixos", "Nederland", "Pays-Bas", "Niederlande", "Países Bajos"),
    "pl": ("Poland", "Polónia", "Polen", "Pologne", "Polen", "Polonia"),
    "pt": ("Portugal", "Portugal", "Portugal", "Portugal", "Portugal", "Portugal"),
    "ro": ("Romania", "Roménia", "Roemenië", "Roumanie", "Rumänien", "Rumanía"),
    "sk": ("Slovakia", "Eslováquia", "Slowakije", "Slovaquie", "Slowakei", "Eslovaquia"),
    "si": ("Slovenia", "Eslovénia", "Slovenië", "Slovénie", "Slowenien", "Eslovenia"),
    "es": ("Spain", "Espanha", "Spanje", "Espagne", "Spanien", "España"),
    "se": ("Sweden", "Suécia", "Zweden", "Suède", "Schweden", "Suecia"),
}

# These are the public catalogue's meaningful directory labels. Less common
# legacy labels use the existing English name as a safe fallback below; no
# canonical category is created or renamed by this migration.
CATEGORY_TRANSLATIONS = {
    "technology": ("Technology", "Tecnologia", "Technologie", "Technologie", "Technologie", "Tecnología"),
    "legal-services": ("Legal Services", "Serviços Jurídicos", "Juridische diensten", "Services juridiques", "Rechtsdienstleistungen", "Servicios jurídicos"),
    "garden-center": ("Garden Center", "Centro de Jardinagem", "Tuincentrum", "Jardinerie", "Gartencenter", "Centro de jardinería"),
    "bookstore": ("Bookstore", "Livraria", "Boekhandel", "Librairie", "Buchhandlung", "Librería"),
    "clothing-store": ("Clothing Store", "Loja de Roupa", "Kledingwinkel", "Magasin de vêtements", "Bekleidungsgeschäft", "Tienda de ropa"),
    "veterinary": ("Veterinary Clinic", "Clínica Veterinária", "Dierenkliniek", "Clinique vétérinaire", "Tierarztpraxis", "Clínica veterinaria"),
    "jewelry-stores": ("Jewellery Store", "Joalharia", "Juwelier", "Bijouterie", "Juweliergeschäft", "Joyería"),
    "spas": ("Spa", "Spa", "Spa", "Spa", "Spa", "Spa"),
    "french-restaurants": ("French Restaurant", "Restaurante Francês", "Frans restaurant", "Restaurant français", "Französisches Restaurant", "Restaurante francés"),
    "hotel": ("Hotel", "Hotel", "Hotel", "Hôtel", "Hotel", "Hotel"),
    "cinemas": ("Cinema", "Cinema", "Bioscoop", "Cinéma", "Kino", "Cine"),
    "business-consultants": ("Business Consultant", "Consultor de Empresas", "Bedrijfsadviseur", "Consultant en entreprise", "Unternehmensberater", "Consultor empresarial"),
    "hostels": ("Hostel", "Hostel", "Hostel", "Auberge de jeunesse", "Hostel", "Albergue"),
    "pizza-restaurants": ("Pizza Restaurant", "Pizzaria", "Pizzeria", "Pizzeria", "Pizzeria", "Pizzería"),
    "shoe-stores": ("Shoe Store", "Sapataria", "Schoenenwinkel", "Magasin de chaussures", "Schuhgeschäft", "Zapatería"),
    "real-estate-agencies": ("Real Estate Agency", "Agência Imobiliária", "Makelaarskantoor", "Agence immobilière", "Immobilienagentur", "Agencia inmobiliaria"),
    "art-galleries": ("Art Gallery", "Galeria de Arte", "Kunstgalerie", "Galerie d'art", "Kunstgalerie", "Galería de arte"),
    "entertainment-nightlife": ("Entertainment & Nightlife", "Entretenimento e Vida Noturna", "Entertainment en nachtleven", "Divertissement et vie nocturne", "Unterhaltung und Nachtleben", "Ocio y vida nocturna"),
    "bed-breakfasts": ("Bed & Breakfast", "Alojamento Local", "Bed & breakfast", "Chambre d'hôtes", "Bed & Breakfast", "Bed & breakfast"),
    "italian-restaurants": ("Italian Restaurant", "Restaurante Italiano", "Italiaans restaurant", "Restaurant italien", "Italienisches Restaurant", "Restaurante italiano"),
    "insurance-agencies": ("Insurance Agency", "Agência de Seguros", "Verzekeringskantoor", "Agence d'assurance", "Versicherungsagentur", "Agencia de seguros"),
    "asian-restaurants": ("Asian Restaurant", "Restaurante Asiático", "Aziatisch restaurant", "Restaurant asiatique", "Asiatisches Restaurant", "Restaurante asiático"),
    "schools": ("School", "Escola", "School", "École", "Schule", "Escuela"),
    "automotive": ("Automotive", "Automóvel", "Automotive", "Automobile", "Automobil", "Automoción"),
    "gas-stations": ("Petrol Station", "Estação de Serviço", "Tankstation", "Station-service", "Tankstelle", "Gasolinera"),
    "bank": ("Bank", "Banco", "Bank", "Banque", "Bank", "Banco"),
    "supermarkets": ("Supermarket", "Supermercado", "Supermarkt", "Supermarché", "Supermarkt", "Supermercado"),
    "electronics-stores": ("Electronics Store", "Loja de Eletrónica", "Elektronicawinkel", "Magasin d'électronique", "Elektronikgeschäft", "Tienda de electrónica"),
    "pharmacy": ("Pharmacy", "Farmácia", "Apotheek", "Pharmacie", "Apotheke", "Farmacia"),
    "medical-laboratories": ("Medical Laboratory", "Laboratório Médico", "Medisch laboratorium", "Laboratoire médical", "Medizinisches Labor", "Laboratorio médico"),
    "gym": ("Gym", "Ginásio", "Sportschool", "Salle de sport", "Fitnessstudio", "Gimnasio"),
    "bowling-alleys": ("Bowling Alley", "Pista de Bowling", "Bowlingbaan", "Bowling", "Bowlingbahn", "Pista de bolos"),
    "libraries": ("Library", "Biblioteca", "Bibliotheek", "Bibliothèque", "Bibliothek", "Biblioteca"),
    "tourist-attractions": ("Tourist Attraction", "Atração Turística", "Toeristische attractie", "Attraction touristique", "Sehenswürdigkeit", "Atracción turística"),
    "fast-food": ("Fast Food", "Fast Food", "Fastfood", "Restauration rapide", "Fast Food", "Comida rápida"),
    "casinos": ("Casino", "Casino", "Casino", "Casino", "Kasino", "Casino"),
    "blockchain-services": ("Blockchain Services", "Serviços de Blockchain", "Blockchaindiensten", "Services blockchain", "Blockchain-Dienstleistungen", "Servicios blockchain"),
    "musical-instruments-repair": ("Musical Instrument Repair", "Reparação de Instrumentos Musicais", "Reparatie van muziekinstrumenten", "Réparation d'instruments de musique", "Reparatur von Musikinstrumenten", "Reparación de instrumentos musicales"),
    "bicycle-repair": ("Bicycle Repair", "Reparação de Bicicletas", "Fietsreparatie", "Réparation de vélos", "Fahrradreparatur", "Reparación de bicicletas"),
    "creative-services": ("Creative Services", "Serviços Criativos", "Creatieve diensten", "Services créatifs", "Kreativdienstleistungen", "Servicios creativos"),
    "employment": ("Employment Services", "Serviços de Emprego", "Arbeidsbemiddeling", "Services d'emploi", "Arbeitsvermittlung", "Servicios de empleo"),
    "renewable-energy": ("Renewable Energy", "Energias Renováveis", "Hernieuwbare energie", "Énergies renouvelables", "Erneuerbare Energien", "Energías renovables"),
    "cafe": ("Café", "Café", "Café", "Café", "Café", "Café"),
    "restaurant": ("Restaurant", "Restaurante", "Restaurant", "Restaurant", "Restaurant", "Restaurante"),
    "pastry-shops": ("Pastry Shop", "Pastelaria", "Banketbakkerij", "Pâtisserie", "Konditorei", "Pastelería"),
    "bakery": ("Bakery", "Padaria", "Bakkerij", "Boulangerie", "Bäckerei", "Panadería"),
    "auto-repair": ("Auto Repair", "Reparação Automóvel", "Autoreparatie", "Réparation Automobile", "Autoreparatur", "Reparación de Automóviles"),
    "taxi-service": ("Taxi Service", "Serviço de Táxi", "Taxidienst", "Service de taxi", "Taxidienst", "Servicio de taxi"),
    "builder": ("Builder", "Construção", "Bouwbedrijf", "Entreprise de construction", "Bauunternehmen", "Constructora"),
    "handyman": ("Handyman", "Serviços de Reparação e Manutenção", "Klusbedrijf", "Services de bricolage", "Handwerker", "Servicios de mantenimiento"),
    "bars-pubs": ("Pub / Bar", "Pub / Bar", "Café / Bar", "Bar / Pub", "Kneipe / Bar", "Pub / Bar"),
    "beauty-salon": ("Beauty Salon", "Salão de Beleza", "Schoonheidssalon", "Institut de beauté", "Schönheitssalon", "Salón de belleza"),
    "cosmetics-store": ("Cosmetics Store", "Loja de Cosmética", "Cosmeticawinkel", "Magasin de cosmétiques", "Kosmetikgeschäft", "Tienda de cosmética"),
    "convenience-store": ("Convenience Store", "Mini-mercado", "Buurtwinkel", "Supérette", "Nahversorger", "Tienda de conveniencia"),
    "supermarkets": ("Grocery Store", "Mercearia", "Supermarkt", "Épicerie", "Lebensmittelgeschäft", "Supermercado"),
    "retail": ("Retail", "Comércio a Retalho", "Detailhandel", "Commerce de détail", "Einzelhandel", "Comercio minorista"),
    "technology": ("Technology", "Tecnologia", "Technologie", "Technologie", "Technologie", "Tecnología"),
    "food-beverage": ("Food & Beverage", "Alimentação e Bebidas", "Voeding en dranken", "Alimentation et boissons", "Lebensmittel und Getränke", "Alimentación y bebidas"),
    "website-design": ("Web Design", "Web Design", "Webdesign", "Conception de sites web", "Webdesign", "Diseño web"),
    "web-development": ("Web Development", "Desenvolvimento Web", "Webontwikkeling", "Développement web", "Webentwicklung", "Desarrollo web"),
    "it-services": ("IT Services", "Serviços Informáticos", "IT-diensten", "Services informatiques", "IT-Dienstleistungen", "Servicios informáticos"),
    "digital-marketing": ("Digital Marketing", "Marketing Digital", "Digitale marketing", "Marketing digital", "Digitales Marketing", "Marketing digital"),
    "mortgage-adviser": ("Mortgage Adviser", "Consultor de Crédito à Habitação", "Hypotheekadviseur", "Conseiller en prêt immobilier", "Baufinanzierungsberater", "Asesor hipotecario"),
    "financial-adviser": ("Financial Adviser", "Consultor Financeiro", "Financieel adviseur", "Conseiller financier", "Finanzberater", "Asesor financiero"),
    "insurance-broker": ("Insurance Broker", "Mediador de Seguros", "Verzekeringsmakelaar", "Courtier en assurances", "Versicherungsmakler", "Corredor de seguros"),
    "accounting-firms": ("Accounting Firm", "Empresa de Contabilidade", "Accountantskantoor", "Cabinet comptable", "Buchhaltungsunternehmen", "Asesoría contable"),
    "bookkeeper": ("Bookkeeper", "Contabilista", "Boekhouder", "Comptable", "Buchhalter", "Contable"),
    "tax-adviser": ("Tax Adviser", "Consultor Fiscal", "Belastingadviseur", "Conseiller fiscal", "Steuerberater", "Asesor fiscal"),
    "real-estate-agencies": ("Real Estate Agency", "Agência Imobiliária", "Makelaarskantoor", "Agence immobilière", "Immobilienagentur", "Agencia inmobiliaria"),
    "property-management": ("Property Management", "Gestão de Imóveis", "Vastgoedbeheer", "Gestion immobilière", "Immobilienverwaltung", "Administración de fincas"),
    "plumber": ("Plumber", "Canalizador", "Loodgieter", "Plombier", "Klempner", "Fontanero"),
    "electrician": ("Electrician", "Eletricista", "Elektricien", "Électricien", "Elektriker", "Electricista"),
    "painter": ("Painter", "Pintor", "Schilder", "Peintre en bâtiment", "Maler", "Pintor"),
    "carpenter": ("Carpenter", "Carpinteiro", "Timmerman", "Menuisier", "Tischler", "Carpintero"),
    "roofer": ("Roofer", "Telhador", "Dakwerker", "Couvreur", "Dachdecker", "Techador"),
    "cleaning-service": ("Cleaning Service", "Serviço de Limpeza", "Schoonmaakdienst", "Service de nettoyage", "Reinigungsdienst", "Servicio de limpieza"),
    "moving-company": ("Moving Company", "Empresa de Mudanças", "Verhuisbedrijf", "Déménageur", "Umzugsunternehmen", "Empresa de mudanzas"),
    "locksmith": ("Locksmith", "Serralheiro", "Slotenmaker", "Serrurier", "Schlüsseldienst", "Cerrajero"),
    "hvac-heating-services": ("HVAC / Heating Services", "Climatização e Aquecimento", "HVAC- en verwarmingsdiensten", "Climatisation et chauffage", "Klima- und Heizungsservice", "Climatización y calefacción"),
    "car-dealers": ("Car Dealer", "Concessionário Automóvel", "Autodealer", "Concessionnaire automobile", "Autohändler", "Concesionario de automóviles"),
    "tyre-shop": ("Tyre Shop", "Casa de Pneus", "Bandencentrale", "Centre de pneus", "Reifendienst", "Tienda de neumáticos"),
    "driving-school": ("Driving School", "Escola de Condução", "Rijschool", "Auto-école", "Fahrschule", "Autoescuela"),
    "dentist": ("Dentist", "Dentista", "Tandarts", "Dentiste", "Zahnarzt", "Dentista"),
    "physiotherapy": ("Physiotherapy", "Fisioterapia", "Fysiotherapie", "Kinésithérapie", "Physiotherapie", "Fisioterapia"),
    "massage-therapist": ("Massage Therapist", "Massagista", "Massagetherapeut", "Massothérapeute", "Massagetherapeut", "Masajista"),
    "nail-salon": ("Nail Salon", "Salão de Unhas", "Nagelsalon", "Bar à ongles", "Nagelstudio", "Salón de manicura"),
    "barber": ("Barber", "Barbeiro", "Barbier", "Barbier", "Barbier", "Barbero"),
    "hair-salon": ("Hair Salon", "Cabeleireiro", "Kapsalon", "Salon de coiffure", "Friseursalon", "Peluquería"),
    "photographer": ("Photographer", "Fotógrafo", "Fotograaf", "Photographe", "Fotograf", "Fotógrafo"),
    "graphic-designer": ("Graphic Designer", "Designer Gráfico", "Grafisch ontwerper", "Graphiste", "Grafikdesigner", "Diseñador gráfico"),
    "catering-service": ("Catering Service", "Serviço de Catering", "Cateringbedrijf", "Service traiteur", "Cateringservice", "Servicio de catering"),
    "courier-service": ("Courier Service", "Serviço de Estafetas", "Koeriersdienst", "Service de livraison", "Kurierdienst", "Servicio de mensajería"),
    "logistics-company": ("Logistics Company", "Empresa de Logística", "Logistiek bedrijf", "Entreprise de logistique", "Logistikunternehmen", "Empresa de logística"),
    "furniture-store": ("Furniture Store", "Loja de Mobiliário", "Meubelwinkel", "Magasin de meubles", "Möbelgeschäft", "Mueblería"),
    "mobile-phone-shop": ("Mobile Phone Shop", "Loja de Telemóveis", "Telefoonwinkel", "Magasin de téléphonie", "Handyshop", "Tienda de telefonía"),
}

ALIASES = {
    "cafe": ("Cafe", "Café", "coffee shop", "cafeteria", "koffiebar", "koffiehuis", "café", "cafe", "Kaffeehaus", "cafetería"),
    "pastry-shops": ("pastelaria", "patisserie", "pâtisserie", "Konditorei"),
    "mortgage-adviser": ("mortgage advisor", "mortgage broker", "hypotheekadvies", "hypotheekadviseur"),
    "website-design": ("website design", "webdesigner", "website designer", "webdesign", "webontwerp"),
}


def populate(apps, schema_editor):
    Country = apps.get_model("listings", "Country")
    Category = apps.get_model("listings", "Category")
    CategoryAlias = apps.get_model("listings", "CategoryAlias")

    for country in Country.objects.all():
        values = COUNTRIES.get(country.slug)
        if not values:
            continue
        country.localized_names = dict(zip(LANGUAGES, values))
        country.localized_slugs = {language: slugify(value) for language, value in zip(LANGUAGES, values)}
        country.save(update_fields=["localized_names", "localized_slugs"])

    used_slugs = {language: set() for language in LANGUAGES}
    for category in Category.objects.filter(is_public=True):
        values = CATEGORY_TRANSLATIONS.get(category.slug)
        if not values:
            values = tuple(category.name for _ in LANGUAGES)
        names = dict(zip(LANGUAGES, values))
        slugs = {}
        for language, value in names.items():
            base = slugify(value) or category.slug
            candidate = base
            suffix = 2
            while candidate in used_slugs[language]:
                candidate = f"{base}-{suffix}"
                suffix += 1
            used_slugs[language].add(candidate)
            slugs[language] = candidate
        category.localized_names = names
        category.localized_slugs = slugs
        category.save(update_fields=["localized_names", "localized_slugs"])

    for slug, terms in ALIASES.items():
        category = Category.objects.filter(slug=slug).first()
        if not category:
            continue
        for term in terms:
            normalized = unicodedata.normalize("NFKD", str(term or ""))
            normalized = "".join(char for char in normalized if not unicodedata.combining(char))
            normalized = re.sub(r"[^\w]+", " ", normalized.casefold()).strip()
            if normalized and not CategoryAlias.objects.filter(normalized_term=normalized).exists():
                CategoryAlias.objects.create(category=category, term=term, normalized_term=normalized)


class Migration(migrations.Migration):
    dependencies = [("listings", "0024_localized_url_values")]
    operations = [migrations.RunPython(populate, migrations.RunPython.noop)]

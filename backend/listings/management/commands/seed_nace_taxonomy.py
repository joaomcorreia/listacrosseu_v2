"""Seed a reviewed user-facing taxonomy guided by NACE Rev. 2.1.

The command deliberately maps public concepts, not raw NACE labels.  It is
idempotent and never deletes or reassigns a Business category.
"""

from django.core.management.base import BaseCommand
from django.db import transaction

from listings.category_suggestions import add_category_alias, create_canonical_category
from listings.models import Category, CategoryClassificationReference


NACE_URL = "https://ec.europa.eu/eurostat/web/nace"
PARENTS = {
    "Technology & Software": ("J", "Information and communication"),
    "Food & Hospitality": ("I", "Accommodation and food service activities"),
    "Retail & E-commerce": ("G", "Wholesale and retail trade"),
    "Construction & Trades": ("F", "Construction"),
    "Professional Services": ("M", "Professional, scientific and technical activities"),
    "Transport & Logistics": ("H", "Transportation and storage"),
    "Automotive": ("G45", "Wholesale and retail trade and repair of motor vehicles"),
    "Health & Wellness": ("Q", "Human health and social work activities"),
    "Beauty & Personal Care": ("S96", "Other personal service activities"),
    "Education & Training": ("P", "Education"),
    "Finance & Insurance": ("K", "Financial and insurance activities"),
    "Legal & Accounting": ("M69", "Legal and accounting activities"),
    "Property & Real Estate": ("L", "Real estate activities"),
    "Tourism & Leisure": ("N79", "Travel agency, tour operator and related activities"),
    "Arts, Media & Events": ("R", "Arts, entertainment and recreation"),
    "Sports & Recreation": ("R93", "Sports activities and amusement and recreation activities"),
    "Manufacturing": ("C", "Manufacturing"),
    "Agriculture": ("A", "Agriculture, forestry and fishing"),
    "Repair & Maintenance": ("S95", "Repair of computers and personal and household goods"),
    "Industrial & B2B Services": ("N", "Administrative and support service activities"),
    "Community & Nonprofit": ("S94", "Activities of membership organisations"),
}

EXISTING_PARENTS = {
    "Technology": "Technology & Software", "Web Development": "Technology & Software", "IT Services": "Technology & Software", "Website Design": "Technology & Software", "Blockchain Services": "Technology & Software",
    "Restaurant": "Food & Hospitality", "Café": "Food & Hospitality", "Cafés & Coffee": "Food & Hospitality", "Bakery": "Food & Hospitality", "Bars & Pubs": "Food & Hospitality", "Hotel": "Food & Hospitality", "Hostels": "Food & Hospitality", "Bed & Breakfasts": "Food & Hospitality", "Catering Service": "Food & Hospitality", "Fast Food": "Food & Hospitality",
    "Retail": "Retail & E-commerce", "Bookstore": "Retail & E-commerce", "Clothing Store": "Retail & E-commerce", "Electronics Stores": "Retail & E-commerce", "Furniture Store": "Retail & E-commerce", "Garden Center": "Retail & E-commerce", "Jewelry Stores": "Retail & E-commerce", "Mobile Phone Shop": "Retail & E-commerce", "Pastry Shops": "Retail & E-commerce", "Pharmacy": "Retail & E-commerce", "Shoe Stores": "Retail & E-commerce", "Supermarkets": "Retail & E-commerce",
    "Builder": "Construction & Trades", "Construction Company": "Construction & Trades", "Contractor": "Construction & Trades", "Carpenter": "Construction & Trades", "Electrician": "Construction & Trades", "Glazier": "Construction & Trades", "HVAC & Heating Services": "Construction & Trades", "Handyman": "Construction & Trades", "Locksmith": "Construction & Trades", "Painter": "Construction & Trades", "Plasterer": "Construction & Trades", "Plumber": "Construction & Trades", "Roofer": "Construction & Trades", "Tiler": "Construction & Trades", "Building Materials Supplier": "Construction & Trades", "Hardware Store": "Construction & Trades", "Plumbing Supplies": "Construction & Trades", "Electrical Supplies": "Construction & Trades", "Renovation Services": "Construction & Trades",
    "Accounting Firms": "Legal & Accounting", "Bookkeeper": "Legal & Accounting", "Tax Adviser": "Legal & Accounting", "Legal Services": "Legal & Accounting", "Business Consultants": "Professional Services", "Digital Marketing": "Professional Services", "Graphic Designer": "Professional Services", "Photographer": "Professional Services", "Employment": "Professional Services",
    "Courier Service": "Transport & Logistics", "Logistics Company": "Transport & Logistics", "Moving Company": "Transport & Logistics", "Taxi Service": "Transport & Logistics",
    "Auto Repair": "Automotive", "Car Dealers": "Automotive", "Gas Stations": "Automotive", "Tyre Shop": "Automotive", "Bicycle Repair": "Repair & Maintenance", "Musical Instruments Repair": "Repair & Maintenance",
    "Dentist": "Health & Wellness", "Medical Laboratories": "Health & Wellness", "Massage Therapist": "Health & Wellness", "Physiotherapy": "Health & Wellness", "Spas": "Health & Wellness", "Veterinary": "Health & Wellness", "Barber": "Beauty & Personal Care", "Beauty Salon": "Beauty & Personal Care", "Hair Salon": "Beauty & Personal Care", "Nail Salon": "Beauty & Personal Care",
    "Schools": "Education & Training", "Bank": "Finance & Insurance", "Financial Adviser": "Finance & Insurance", "Insurance Agencies": "Finance & Insurance", "Insurance Broker": "Finance & Insurance", "Mortgage Adviser": "Finance & Insurance", "Property Management": "Property & Real Estate", "Real Estate Agencies": "Property & Real Estate",
    "Tourist Attractions": "Tourism & Leisure", "Art Galleries": "Arts, Media & Events", "Cinemas": "Arts, Media & Events", "Creative Services": "Arts, Media & Events", "Entertainment & Nightlife": "Arts, Media & Events", "Casinos": "Arts, Media & Events", "Bowling Alleys": "Sports & Recreation", "Gym": "Sports & Recreation",
}


class Command(BaseCommand):
    help = "Create reviewed parent categories, aliases, and NACE reference mappings without removing existing taxonomy."

    @transaction.atomic
    def handle(self, *args, **options):
        parents = {}
        for name, (code, label) in PARENTS.items():
            category, _ = create_canonical_category(name=name)
            parents[name] = category
            CategoryClassificationReference.objects.update_or_create(category=category, scheme="nace_rev_2_1", code=code, defaults={"label": label, "level": "section/group", "source_url": NACE_URL})
        for name, parent_name in EXISTING_PARENTS.items():
            category = Category.objects.filter(name=name).first()
            if category and category != parents[parent_name] and category.parent_id != parents[parent_name].id:
                category.parent = parents[parent_name]
                category.save(update_fields=["parent"])
        game, _ = create_canonical_category(name="Game Development")
        if game.parent_id != parents["Technology & Software"].id:
            game.parent = parents["Technology & Software"]
            game.save(update_fields=["parent"])
        CategoryClassificationReference.objects.update_or_create(category=game, scheme="nace_rev_2_1", code="J58.21", defaults={"label": "Publishing of computer games", "level": "class", "source_url": NACE_URL})
        for term in ("Gaming company", "Game developer", "Game studio", "Video game developer", "Gaming studio"):
            add_category_alias(category=game, term=term)
        self.stdout.write(self.style.SUCCESS(f"Parents: {len(parents)}; categories: {Category.objects.count()}; aliases: {Category.objects.filter(aliases__isnull=False).distinct().count()}"))

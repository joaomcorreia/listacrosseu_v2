"""Fictional claimed fixtures. Never creates website documents."""
from pathlib import Path
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand,CommandError
from django.db import transaction
from listings.models import Business, BusinessClaimRequest, Category, Country, City, GeneratedWebsiteDraft
from listings.services.generated_engine_entitlements import set_website_entitlement

FIXTURES = [
 ('hospitality','Harbour Table [local test]','restaurant','restaurant-editorial-v2','Portuguese cooking by the harbour. We prepare grilled fish, seasonal vegetables and small plates for guests who want to share a meal.', [('Grilled fish','Served with seasonal vegetables.'),('Small plates','Choose dishes to share at the table.'),('Vegetarian lunch','A changing selection of vegetable dishes.')], 'Seasonal ingredients selected for our menu.\nA welcoming table for families and friends.'),
 ('service','Clear Path Consulting [local test]','consultant','professional-focus-v2','Practical support for independent business owners. We help organise administrative work, document processes and prepare relocation checklists. Tell us what you need and we will discuss the appropriate support.', [('Business administration','Support organising your administrative documents.'),('Process documentation','Clear descriptions of how your team works.'),('Relocation planning','A practical checklist based on your stated requirements.')], 'Clear written steps for each agreed assignment.\nSupport tailored to the information you provide.'),
 ('retail','Portuguese Pantry [local test]','retail','atelier-boutique-v2','A neighbourhood store for Portuguese food and table essentials. Browse our pantry selection and ask about ingredients, serving ideas and products currently in the shop.', [('Pantry selection','Portuguese ingredients for everyday cooking.'),('Table selection','Products chosen for sharing food with friends.'),('Seasonal selection','Ask in the shop about current availability.')], 'Product information explained in person.\nA neighbourhood shop where you can ask questions.'),
]

class Command(BaseCommand):
    help='Create three labelled, rich claimed-business fixtures in the isolated local database.'

    @transaction.atomic
    def handle(self, **options):
        expected=settings.GENERATED_ENGINE_STORE.parent/'integration.sqlite3'
        if not settings.DEBUG or not getattr(settings,'GENERATED_ENGINE_INTEGRATION',False) or Path(settings.DATABASES['default']['NAME']).resolve()!=expected.resolve():
            raise CommandError('Use the isolated generated_engine_integration profile only.')
        user,created=get_user_model().objects.get_or_create(username='creation-owner',defaults={'email':'creation-owner@local.example'})
        if created:
            user.set_password('LocalCreate-2026!');user.save()
        country,_=Country.objects.get_or_create(name='Belgium',defaults={'code':'BE'})
        city,_=City.objects.get_or_create(country=country,slug='antwerpen',defaults={'name':'Antwerpen'})
        # Reuse local source media already registered on the restaurant fixture;
        # assign only its Business-level files, not another owner's website assets.
        original=Business.objects.filter(slug='local-website-proof-a').first()
        for index,(slug,name,category_name,preset,about,services,why) in enumerate(FIXTURES):
            category,_=Category.objects.get_or_create(slug='creation-'+category_name,defaults={'name':category_name,'recommended_template_family':preset,'is_public':False})
            business,created=Business.objects.get_or_create(slug='creation-proof-'+slug,defaults={'name':name,'country':country,'city':city,'category':category,'is_published':False,'tier':'claimed','address':'Example Street '+str(10+index),'postal_code':'2000','phone':'+32 3 555 010'+str(index),'business_contact_email':slug+'@local.example','spoken_languages':['en','pt'],'description':about,'latitude':51.2194,'longitude':4.4025})
            if created:
                # Fixtures use explicit existing Business media files via hard
                # links within the same local media root (no duplicate bytes).
                media=[]
                if slug!='service' and original:
                    for n,src in enumerate((original.premium_images or [])[:3]):
                        source=Path(settings.MEDIA_ROOT)/src.removeprefix('/media/')
                        if source.is_file():
                            relative=f'business_backgrounds/creation-{slug}-{n}{source.suffix}'
                            target=Path(settings.MEDIA_ROOT)/relative;target.parent.mkdir(parents=True,exist_ok=True)
                            if not target.exists(): target.hardlink_to(source)
                            media.append('/media/'+relative)
                draft={'name':name,'description':about,'section_1_title':'About '+name.replace(' [local test]',''),'section_2_title':'What we offer','section_3_title':'How we work','description_3':why,'services':[{'name':title,'description':body} for title,body in services], 'faq_items':[{'question':'How can I contact you?','answer':'Use the phone or email shown below to discuss your request.'},{'question':'Where can I find you?','answer':business.address+', Antwerpen.'}], 'gallery_images':media,'background_image':media[0] if media else '', 'about_image':media[1] if len(media)>1 else '', 'content_language':'en','opening_hours':[{'day':'Monday','hours':'09:00-17:00'},{'day':'Tuesday','hours':'09:00-17:00'},{'day':'Saturday','hours':'Closed'}], 'section_enabled':{'about':True,'what_we_do':True,'why_choose':True,'photos':bool(media),'hours':True,'faq':True,'contact':True}}
                business.premium_sidebar={'_claimed_listing':{'draft':draft},'_dashboard':{'social_links':{}}}
                business.image_url=media[0] if media else '';business.premium_images=media;business.save()
            BusinessClaimRequest.objects.get_or_create(listing=business,owner=user,defaults={'email':user.email,'name':name,'business_name':name,'status':'verified'})
            record,_=GeneratedWebsiteDraft.objects.get_or_create(business=business)
            set_website_entitlement(record,'generated_multilingual','active')
            self.stdout.write(f'{slug}: business {business.pk} -> /local-generated-engine/businesses/{business.pk}/create')

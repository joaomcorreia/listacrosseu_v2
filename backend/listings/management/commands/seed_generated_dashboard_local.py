"""Isolated customer-journey examples; never alters existing website fixtures."""
from pathlib import Path
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from listings.models import Business, BusinessClaimRequest, GeneratedWebsiteDraft
from listings.services.generated_engine_entitlements import set_website_entitlement

class Command(BaseCommand):
    help = 'Prepare three customer dashboard cases in the isolated integration database.'

    @transaction.atomic
    def handle(self, **options):
        expected = settings.GENERATED_ENGINE_STORE.parent / 'integration.sqlite3'
        if not settings.DEBUG or not getattr(settings, 'GENERATED_ENGINE_INTEGRATION', False) or Path(settings.DATABASES['default']['NAME']).resolve() != expected.resolve():
            raise CommandError('Use the isolated integration profile only.')
        owner, created = get_user_model().objects.get_or_create(username='dashboard-owner', defaults={'email':'dashboard-owner@local.example'})
        if created:
            owner.set_password('DashboardWebsite-2026!'); owner.save()
        from copy import deepcopy
        for family, name in [('hospitality','Harbour Table'), ('service','Caminho Claro'), ('retail','Portuguese Pantry')]:
            source = Business.objects.get(slug='creation-proof-'+family)
            business, created = Business.objects.get_or_create(slug='dashboard-proof-'+family, defaults={'name':name,'category':source.category,'city':source.city,'country':source.country,'tier':'claimed','is_published':False,'description':source.description,'phone':source.phone,'business_contact_email':source.business_contact_email,'address':source.address,'postal_code':source.postal_code})
            if created:
                draft=deepcopy(source.premium_sidebar['_claimed_listing']['draft']);draft['name']=name
                draft['section_1_title']='About '+name
                if family=='service':
                    draft.update(content_language='pt',description='Apoio prático para profissionais independentes. Organizamos documentos administrativos, documentamos processos e preparamos listas para a mudança. Conte-nos o que precisa para conversarmos sobre o apoio adequado.',section_1_title='Sobre nós',section_2_title='Os nossos serviços',section_3_title='Como trabalhamos',description_3='Documentação clara para cada tarefa.\nApoio adaptado à informação que nos fornece.',services=[{'name':'Organização administrativa','description':'Apoio na organização dos seus documentos.'},{'name':'Documentação de processos','description':'Descrição clara da forma como trabalha.'},{'name':'Planeamento da mudança','description':'Uma lista prática baseada nas suas necessidades.'}],faq_items=[{'question':'Como posso contactar?','answer':'Utilize o telefone ou email indicados nesta página.'}],languages=['pt','en','de','fr'])
                    # A clearly synthetic monogram for the logo-only test; no customer photo invented.
                    from PIL import Image, ImageDraw
                    relative='business_logos/dashboard-proof-monogram.png';target=Path(settings.MEDIA_ROOT)/relative;target.parent.mkdir(parents=True,exist_ok=True)
                    if not target.exists():
                        logo=Image.new('RGB',(120,120),'#183441');ImageDraw.Draw(logo).text((40,50),'CC',fill='white');logo.save(target)
                    draft['logo_url']='/media/'+relative
                if family!='hospitality':
                    draft.update(gallery_images=[],background_image='',about_image='',about_image_disabled=True)
                business.premium_sidebar={'_claimed_listing':{'draft':draft}}
                business.image_url=draft.get('background_image','');business.premium_images=draft.get('gallery_images',[]);business.save()
            BusinessClaimRequest.objects.get_or_create(listing=business,owner=owner,defaults={'email':owner.email,'name':name,'business_name':name,'status':'verified'})
            record,_=GeneratedWebsiteDraft.objects.get_or_create(business=business)
            set_website_entitlement(record,'generated_multilingual' if family=='service' else 'generated_single','active')
            self.stdout.write(f'{family}: {business.pk} /en/dashboard/generated-website?business={business.pk}')

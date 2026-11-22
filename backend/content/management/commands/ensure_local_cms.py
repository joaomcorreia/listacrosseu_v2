"""Safely ensure the two required local conversion pages exist."""
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.conf import settings
from content.models import Page


class Command(BaseCommand):
    help = "Create missing local homepage/conversion CMS fixtures without replacing edits."

    def handle(self, *args, **options):
        if not settings.DEBUG or not getattr(settings, "GENERATED_ENGINE_INTEGRATION", False):
            raise CommandError("This command is restricted to the isolated local integration profile.")
        for key, command in (("home", "seed_homepage_sections"), ("list-your-business", "seed_list_your_business_page")):
            page = Page.objects.filter(key=key).first()
            if page and page.sections.exists():
                self.stdout.write(f"{key}: existing sections preserved")
                continue
            call_command(command)

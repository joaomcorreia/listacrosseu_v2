from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def seed_customer_dashboard_announcement(apps, schema_editor):
    Announcement = apps.get_model("listings", "CustomerDashboardAnnouncement")
    Announcement.objects.using(schema_editor.connection.alias).get_or_create(
        pk=1,
        defaults={
            "enabled": True,
            "revision": 1,
            "support_email": "support@listacross.eu",
            "translations": {
                "en": {"title": "Platform Update in Progress", "intro": "We are currently completing several improvements to ListAcrossEU. During this period, some MicroSite editing and translation features may not work as expected.", "listing": "Your existing published business listing remains available.", "email_notice": "We will notify you by email once the improvements are complete and you can update your MicroSite.", "support": "If you have any questions, need assistance or experience any difficulties, please contact us at", "thanks": "Thank you for your patience and for being part of ListAcrossEU.", "signature": "The ListAcrossEU Team"},
                "nl": {"title": "Platformupdate in uitvoering", "intro": "We werken momenteel aan verschillende verbeteringen voor ListAcrossEU. In deze periode werken sommige functies voor het bewerken en vertalen van MicroSites mogelijk niet zoals verwacht.", "listing": "Uw bestaande gepubliceerde bedrijfsvermelding blijft beschikbaar.", "email_notice": "We laten u per e-mail weten wanneer de verbeteringen zijn afgerond en u uw MicroSite weer kunt bijwerken.", "support": "Heeft u vragen, hulp nodig of ondervindt u problemen? Neem dan contact met ons op via", "thanks": "Bedankt voor uw geduld en dat u deel uitmaakt van ListAcrossEU.", "signature": "Het ListAcrossEU-team"},
                "pt": {"title": "Atualização da plataforma em curso", "intro": "Estamos a concluir várias melhorias na ListAcrossEU. Durante este período, algumas funcionalidades de edição e tradução do MicroSite poderão não funcionar como esperado.", "listing": "A sua ficha empresarial publicada continua disponível.", "email_notice": "Enviaremos um e-mail quando as melhorias estiverem concluídas e puder atualizar o seu MicroSite.", "support": "Se tiver dúvidas, precisar de ajuda ou encontrar dificuldades, contacte-nos através de", "thanks": "Agradecemos a sua paciência e por fazer parte da ListAcrossEU.", "signature": "A equipa ListAcrossEU"},
                "fr": {"title": "Mise à jour de la plateforme en cours", "intro": "Nous apportons actuellement plusieurs améliorations à ListAcrossEU. Pendant cette période, certaines fonctions de modification et de traduction des MicroSites peuvent ne pas fonctionner comme prévu.", "listing": "Votre fiche d’entreprise publiée reste disponible.", "email_notice": "Nous vous informerons par e-mail lorsque les améliorations seront terminées et que vous pourrez modifier votre MicroSite.", "support": "Si vous avez des questions, besoin d’aide ou rencontrez des difficultés, contactez-nous à l’adresse suivante :", "thanks": "Merci de votre patience et de faire partie de ListAcrossEU.", "signature": "L’équipe ListAcrossEU"},
                "es": {"title": "Actualización de la plataforma en curso", "intro": "Estamos completando varias mejoras en ListAcrossEU. Durante este periodo, es posible que algunas funciones de edición y traducción de MicroSites no funcionen como se espera.", "listing": "Su ficha de empresa publicada sigue disponible.", "email_notice": "Le avisaremos por correo electrónico cuando finalicen las mejoras y pueda actualizar su MicroSite.", "support": "Si tiene preguntas, necesita ayuda o experimenta algún problema, póngase en contacto con nosotros en", "thanks": "Gracias por su paciencia y por formar parte de ListAcrossEU.", "signature": "El equipo de ListAcrossEU"},
                "de": {"title": "Plattformaktualisierung läuft", "intro": "Wir nehmen derzeit mehrere Verbesserungen an ListAcrossEU vor. Während dieser Zeit funktionieren einige Funktionen zum Bearbeiten und Übersetzen von MicroSites möglicherweise nicht wie erwartet.", "listing": "Ihr bestehender veröffentlichter Geschäftseintrag bleibt verfügbar.", "email_notice": "Wir informieren Sie per E-Mail, sobald die Verbesserungen abgeschlossen sind und Sie Ihre MicroSite aktualisieren können.", "support": "Wenn Sie Fragen haben, Unterstützung benötigen oder Schwierigkeiten auftreten, kontaktieren Sie uns bitte unter", "thanks": "Vielen Dank für Ihre Geduld und dafür, dass Sie Teil von ListAcrossEU sind.", "signature": "Das ListAcrossEU-Team"},
            },
        },
    )


def unseed_customer_dashboard_announcement(apps, schema_editor):
    # Preserve administrator-edited announcement content during rollback.
    pass


class Migration(migrations.Migration):
    dependencies = [
        ("listings", "0075_category_classification_code_long"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="CustomerDashboardAnnouncement",
            fields=[
                ("id", models.PositiveSmallIntegerField(default=1, editable=False, primary_key=True, serialize=False)),
                ("enabled", models.BooleanField(default=True)),
                ("revision", models.PositiveIntegerField(default=1)),
                ("support_email", models.EmailField(default="support@listacross.eu", max_length=254)),
                ("translations", models.JSONField(default=dict)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("updated_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="dashboard_announcement_updates", to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "verbose_name": "customer dashboard announcement",
                "verbose_name_plural": "customer dashboard announcement",
            },
        ),
        migrations.RunPython(seed_customer_dashboard_announcement, unseed_customer_dashboard_announcement),
    ]

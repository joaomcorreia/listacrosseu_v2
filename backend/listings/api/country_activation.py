"""ISO 3166-1 country activation for listing forms."""

import unicodedata

import pycountry
from django.db import IntegrityError, transaction
from django.utils.text import slugify
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.models import Country
from .serializers import CountrySerializer


def _normalized_name(value):
    value = unicodedata.normalize("NFKC", str(value or ""))
    return " ".join(value.casefold().split())


def _country_aliases(country):
    return {
        _normalized_name(getattr(country, key, ""))
        for key in ("name", "official_name", "common_name")
        if getattr(country, key, "")
    }


def _unique_name_aliases():
    """Only use aliases that unambiguously identify one ISO country."""
    by_alias = {}
    for entry in pycountry.countries:
        for alias in _country_aliases(entry):
            by_alias.setdefault(alias, set()).add(entry.alpha_2)
    return {alias: next(iter(codes)) for alias, codes in by_alias.items() if len(codes) == 1}


def _existing_country(entry):
    by_code = Country.objects.filter(code__iexact=entry.alpha_2).order_by("id").first()
    if by_code:
        return by_code

    by_name = Country.objects.filter(name__iexact=entry.name).order_by("id").first()
    if by_name:
        return by_name

    aliases = {
        alias
        for alias, alpha_2 in _unique_name_aliases().items()
        if alpha_2 == entry.alpha_2
    }
    if not aliases:
        return None
    for alias in sorted(aliases):
        candidate = Country.objects.filter(name__iexact=alias).order_by("id").first()
        if candidate:
            return candidate
    return None


def _slug_for(entry):
    base = slugify(entry.name) or entry.alpha_2.lower()
    if not Country.objects.filter(slug=base).exists():
        return base
    # Keep an existing URL intact when a legacy slug collides with this ISO name.
    candidate = f"{base}-{entry.alpha_2.lower()}"
    if not Country.objects.filter(slug=candidate).exists():
        return candidate
    suffix = 2
    while Country.objects.filter(slug=f"{candidate}-{suffix}").exists():
        suffix += 1
    return f"{candidate}-{suffix}"


def _serialize_country(country, request):
    return CountrySerializer(country, context={"request": request}).data


class CountryActivationOptionsView(APIView):
    """Return ISO countries not already represented in the directory."""

    permission_classes = [AllowAny]

    def get(self, request):
        existing_codes = {
            str(code).upper()
            for code in Country.objects.exclude(code="").values_list("code", flat=True)
        }
        existing_names = {
            _normalized_name(name)
            for name in Country.objects.exclude(name="").values_list("name", flat=True)
        }
        unique_aliases = _unique_name_aliases()
        options = [
            {"code": entry.alpha_2, "name": entry.name}
            for entry in pycountry.countries
            if entry.alpha_2 not in existing_codes
            and _normalized_name(entry.name) not in existing_names
            and not any(
                alias in existing_names and unique_aliases.get(alias) == entry.alpha_2
                for alias in _country_aliases(entry)
            )
        ]
        options.sort(key=lambda item: (item["name"].casefold(), item["code"]))
        return Response(options)


class ActivateCountryView(APIView):
    """Create or return a country selected from the ISO 3166-1 catalogue."""

    permission_classes = [AllowAny]

    def post(self, request):
        if set(request.data.keys()) != {"code"}:
            return Response(
                {"detail": "Select a country from the ISO catalogue."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        code = request.data.get("code")
        if not isinstance(code, str) or len(code.strip()) != 2:
            return Response({"detail": "Select a valid ISO country code."}, status=status.HTTP_400_BAD_REQUEST)
        entry = pycountry.countries.get(alpha_2=code.strip().upper())
        if entry is None:
            return Response({"detail": "Select a valid ISO country code."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            with transaction.atomic():
                country = _existing_country(entry)
                created = country is None
                if created:
                    country, created = Country.objects.get_or_create(
                        name=entry.name,
                        defaults={"code": entry.alpha_2, "slug": _slug_for(entry)},
                    )
                elif not country.code:
                    country.code = entry.alpha_2
                    country.save(update_fields=["code"])
        except IntegrityError:
            # The Country.name uniqueness constraint makes concurrent requests
            # converge on one record. Re-read the winner after transaction exit.
            country = _existing_country(entry) or Country.objects.filter(name__iexact=entry.name).first()
            created = False
            if country is None:
                return Response({"detail": "Country activation could not be completed."}, status=status.HTTP_409_CONFLICT)

        return Response(
            {"country": _serialize_country(country, request), "created": created},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

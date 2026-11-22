import hashlib
import json
import os
import threading
from types import SimpleNamespace

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from .services.generated_engine import validate_document
from .services.ai_suggestions import build_suggestion_context

_lock = threading.Lock()


def local_request(request):
    return (getattr(settings, "GENERATED_ENGINE_LOCAL", False) and settings.DEBUG
            and request.META.get("REMOTE_ADDR") in {"127.0.0.1", "::1"}
            and request.get_host().split(":")[0] in {"127.0.0.1", "localhost", "testserver"}
            and request.headers.get("X-Generated-Engine-Local") == "1"
            and not request.headers.get("Origin"))


def read_document():
    path = settings.GENERATED_ENGINE_STORE
    return validate_document(json.loads((path if path.exists() else settings.GENERATED_ENGINE_FIXTURE).read_text(encoding="utf-8")))


def revision(document):
    return hashlib.sha256(json.dumps(document, sort_keys=True).encode()).hexdigest()


@csrf_exempt
def document_view(request):
    if not local_request(request):
        return JsonResponse({"detail": "Not found."}, status=404)
    if request.method not in {"GET", "PUT"}:
        return JsonResponse({"detail": "Method not allowed."}, status=405)
    try:
        with _lock:
            document = read_document()
            if request.method == "PUT":
                if request.headers.get("If-Match") != revision(document):
                    return JsonResponse({"detail": "This draft changed in another tab. Reload before saving."}, status=409)
                if len(request.body) > 8_000_000:
                    return JsonResponse({"detail": "Draft exceeds the local 8 MB limit."}, status=413)
                incoming = validate_document(json.loads(request.body))
                if incoming["id"] != document["id"]:
                    return JsonResponse({"detail": "This local draft belongs to another website."}, status=400)
                document = incoming
                destination = settings.GENERATED_ENGINE_STORE
                destination.parent.mkdir(parents=True, exist_ok=True)
                temporary = destination.with_suffix(".tmp")
                temporary.write_text(json.dumps(document, ensure_ascii=False, indent=2), encoding="utf-8")
                os.replace(temporary, destination)
            response = JsonResponse({"document": document, "revision": revision(document)})
            response["Cache-Control"] = "no-store"
            response["X-Robots-Tag"] = "noindex, nofollow"
            return response
    except (ValueError, TypeError, KeyError) as error:
        return JsonResponse({"detail": str(error)}, status=400)


@csrf_exempt
def suggestion_view(request):
    if not local_request(request):
        return JsonResponse({"detail": "Not found."}, status=404)
    if request.method != "POST":
        return JsonResponse({"detail": "Method not allowed."}, status=405)
    try:
        payload = json.loads(request.body)
        document = validate_document(payload["document"])
        target = payload["target"]
        section = next(item for item in document["sections"] if item["id"] == target["sectionId"])
        kind = section["type"]
        field = target["field"]
        mapped_kind = {"highlights": "why_choose", "cta": "hero"}.get(kind, kind)
        mapped_field = {"body": {"hero": "tagline", "contact": "message"}.get(mapped_kind, "text")}.get(field, field)
        if target.get("itemId"):
            index = section["itemIds"].index(target["itemId"])
            mapped_field = ("question" if field == "title" else "answer") if kind == "faq" else ("name" if field == "title" else "description")
            ai_field = f"{mapped_kind}.{index}.{mapped_field}"
        else:
            ai_field = f"{mapped_kind}.{mapped_field}"
        business = SimpleNamespace(name=document["shared"]["name"], city_id=1, city=SimpleNamespace(name=document["shared"]["city"]), country_id=1, country=SimpleNamespace(name=document["shared"]["country"]), category_id=None, description="", business_type="Restaurant")
        current = str(payload.get("current_value", ""))
        if len(current) > 4000:
            raise ValueError("Text exceeds the suggestion limit.")
        context = build_suggestion_context(business=business, draft={}, field=ai_field, current_value=current, language=payload["language"])
        # Deliberately no provider/network call in a LOCAL ONLY proof. This exercises
        # the existing field eligibility and factual-context contract with fixtures.
        phrases = {
            "en": ["A little Portugal, right here in Antwerp.", "Pull up a chair. Make yourself at home."],
            "pt": ["Um pouco de Portugal, aqui em Antuérpia.", "Sente-se à mesa. Sinta-se em casa."],
            "nl": ["Een beetje Portugal, hier in Antwerpen.", "Schuif aan. Voel je thuis."],
            "fr": ["Un peu de Portugal, ici à Anvers.", "Prenez place. Vous êtes chez vous."],
        }
        options = phrases.get(context["language"], phrases["en"])
        return JsonResponse({"suggestion": options[int(payload.get("attempt", 0)) % len(options)], "source": "local-fixture", "language": context["language"]})
    except (ValueError, TypeError, KeyError, StopIteration) as error:
        return JsonResponse({"detail": str(error) or "Unsupported suggestion field."}, status=400)

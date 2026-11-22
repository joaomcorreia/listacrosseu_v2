from django.db import transaction, IntegrityError, OperationalError
from rest_framework.response import Response
from .generated_engine import GeneratedEngineDraftView, response_payload
from listings.services.generated_engine_creation import creation_options, create_website


class GeneratedEngineCreationView(GeneratedEngineDraftView):
    http_method_names = ['get','post','options']

    def get(self, request, business_id):
        return Response(creation_options(self.business(request,business_id)))

    def post(self, request, business_id):
        try:
            with transaction.atomic():
                business = self.business(request,business_id,lock=True)
                created = create_website(business,request.data)
                return Response({**response_payload(business),'created':created},status=201 if created else 200)
        except (ValueError,TypeError,KeyError,AttributeError) as error:
            return Response({'detail':str(error)},status=400)
        except (IntegrityError,OperationalError):
            return Response({'detail':'Website creation is already in progress. Retry to open the existing website.'},status=409)

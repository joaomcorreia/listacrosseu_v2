"""
Geo-specific API views for city and location pages.
These endpoints are optimized for the frontend location pages.
"""
from django.db.models import Count, Q
from rest_framework import generics
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.models import Country, City, Town, Business
from listings.api.serializers import CountrySerializer, CitySerializer, TownSerializer, BusinessSerializer
from listings.public_querysets import public_businesses, public_business_relation_q, public_presentation_priority
from listings.url_localization import resolve_city_param, resolve_country_param


class CityDetailView(generics.RetrieveAPIView):
    """
    Get city details by slug, including country info.
    """
    lookup_field = "slug"
    queryset = City.objects.all().select_related("country")
    serializer_class = CitySerializer

    def get_object(self):
        city = resolve_city_param(self.kwargs["slug"])
        if city is None:
            from django.http import Http404

            raise Http404
        self.check_object_permissions(self.request, city)
        return city


class CityBusinessesView(APIView):
    """
    Get businesses in a specific city.
    """
    def get(self, request, city_slug):
        try:
            city = resolve_city_param(city_slug)
            if not city:
                return Response({"error": "City not found"}, status=404)
            businesses = public_businesses().filter(city=city).select_related("country", "city", "town", "category")
            
            # Apply pagination
            limit = min(int(request.query_params.get('limit', 20)), 100)
            offset = int(request.query_params.get('offset', 0))
            
            total_count = businesses.count()
            businesses = list(businesses.annotate(public_priority=public_presentation_priority()).order_by(
                "public_priority", "created_at", "name", "id"
            ))
            businesses = businesses[offset:offset + limit]
            
            serializer = BusinessSerializer(businesses, many=True, context={"request": request})
            
            return Response({
                "city": CitySerializer(city, context={"request": request}).data,
                "businesses": serializer.data,
                "total_count": total_count,
                "has_more": (offset + limit) < total_count
            })
        except City.DoesNotExist:
            return Response({"error": "City not found"}, status=404)


class TownDetailView(generics.RetrieveAPIView):
    """
    Get town details by slug, including city and country info.
    """
    lookup_field = "slug"
    queryset = Town.objects.all().select_related("city__country")
    serializer_class = TownSerializer


class TownBusinessesView(APIView):
    """
    Get businesses in a specific town.
    """
    def get(self, request, town_slug):
        try:
            town = Town.objects.get(slug=town_slug)
            businesses = public_businesses().filter(town=town).select_related("country", "city", "town", "category")
            
            # Apply pagination
            limit = min(int(request.query_params.get('limit', 20)), 100)
            offset = int(request.query_params.get('offset', 0))
            
            total_count = businesses.count()
            businesses = list(businesses.annotate(public_priority=public_presentation_priority()).order_by(
                "public_priority", "created_at", "name", "id"
            ))
            businesses = businesses[offset:offset + limit]
            
            serializer = BusinessSerializer(businesses, many=True)
            
            return Response({
                "town": TownSerializer(town).data,
                "businesses": serializer.data,
                "total_count": total_count,
                "has_more": (offset + limit) < total_count
            })
        except Town.DoesNotExist:
            return Response({"error": "Town not found"}, status=404)


class CitiesWithBusinessesView(APIView):
    """
    Get all cities that have businesses, with business counts.
    """
    def get(self, request):
        country_slug = request.query_params.get('country', None)
        
        visible_businesses = public_business_relation_q()
        cities = City.objects.annotate(
            business_count=Count('businesses', filter=visible_businesses, distinct=True)
        ).filter(business_count__gt=0).select_related('country')
        
        if country_slug:
            country = resolve_country_param(country_slug)
            cities = cities.filter(country=country) if country else cities.none()
        
        cities = cities.order_by('-business_count', 'name')
        
        # Apply pagination
        limit = min(int(request.query_params.get('limit', 50)), 200)
        offset = int(request.query_params.get('offset', 0))
        
        total_count = cities.count()
        cities = cities[offset:offset + limit]
        
        data = []
        for city in cities:
            city_data = CitySerializer(city, context={"request": request}).data
            city_data['business_count'] = city.business_count
            data.append(city_data)
        
        return Response({
            "cities": data,
            "total_count": total_count,
            "has_more": (offset + limit) < total_count
        })


class TownsWithBusinessesView(APIView):
    """
    Get all towns that have businesses, with business counts.
    """
    def get(self, request):
        city_slug = request.query_params.get('city', None)
        
        visible_businesses = public_business_relation_q()
        towns = Town.objects.annotate(
            business_count=Count('businesses', filter=visible_businesses, distinct=True)
        ).filter(business_count__gt=0).select_related('city__country')
        
        if city_slug:
            city = resolve_city_param(city_slug)
            towns = towns.filter(city=city) if city else towns.none()
        
        towns = towns.order_by('-business_count', 'name')
        
        # Apply pagination
        limit = min(int(request.query_params.get('limit', 50)), 200)
        offset = int(request.query_params.get('offset', 0))
        
        total_count = towns.count()
        towns = towns[offset:offset + limit]
        
        data = []
        for town in towns:
            town_data = TownSerializer(town).data
            town_data['business_count'] = town.business_count
            data.append(town_data)
        
        return Response({
            "towns": data,
            "total_count": total_count,
            "has_more": (offset + limit) < total_count
        })

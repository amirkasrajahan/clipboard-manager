from django.http import JsonResponse
from django.urls import include, path

urlpatterns = [path('history', include('clipboard.urls'))]

# Django's default 404/500 pages are HTML; keep the API always-JSON.
handler404 = lambda request, exception: JsonResponse({'error': 'not found'}, status=404)
handler500 = lambda request: JsonResponse({'error': 'internal server error'}, status=500)

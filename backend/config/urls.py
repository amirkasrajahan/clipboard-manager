from django.http import JsonResponse
from django.urls import include, path

urlpatterns = [path('history', include('clipboard.urls'))]

# Django's default 404/500 pages are HTML; keep the API always-JSON.


def handler404(request, exception):
    return JsonResponse({'error': 'not found'}, status=404)


def handler500(request):
    return JsonResponse({'error': 'internal server error'}, status=500)

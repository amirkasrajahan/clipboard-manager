import json

from django.http import JsonResponse
from django.shortcuts import render
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods

from .models import ClipboardItem


def error(message, status):
    return JsonResponse({'error': message}, status=status)


def parse_json(request):
    """Return the body as a dict, or None if it's malformed / not an object."""
    try:
        data = json.loads(request.body)
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


@csrf_exempt
@require_http_methods(['GET', 'POST'])
def history(request):
    if request.method == 'GET':
        # newest first, capped at 50
        items = ClipboardItem.objects.order_by('-timestamp')[:50]
        # Same URL, two audiences: browsers (Accept: text/html) get a readable
        # page, the React app's fetch() (Accept: */*) keeps getting JSON.
        if 'text/html' in request.headers.get('Accept', ''):
            return render(request, 'clipboard/history.html', {
                'items': items,
                'total': ClipboardItem.objects.count(),
                'favorites': ClipboardItem.objects.filter(favorite=True).count(),
            })
        return JsonResponse([i.to_dict() for i in items], safe=False)

    data = parse_json(request)
    if data is None:
        return error('bad request', 400)
    text = data.get('text', '')
    if not isinstance(text, str):
        return error('text must be a string', 400)
    text = text.strip()
    if len(text) > 10000:
        return error('text is too long', 400)
    if not text:
        return error('text is required', 400)

    # if this text exists anywhere in history, bump it to the top instead of
    # inserting a duplicate row (handles copy A, B, A — not just A, A)
    existing = ClipboardItem.objects.filter(text=text).first()
    if existing:
        existing.timestamp = timezone.now()
        existing.save()
        return JsonResponse(existing.to_dict())

    return JsonResponse(ClipboardItem.objects.create(text=text).to_dict(), status=201)


@csrf_exempt
@require_http_methods(['PATCH', 'DELETE'])
def item(request, item_id):
    obj = ClipboardItem.objects.filter(pk=item_id).first()
    if obj is None:
        return error('not found', 404)

    if request.method == 'DELETE':
        obj.delete()
        return JsonResponse({'deleted': item_id})

    data = parse_json(request)
    if data is None:
        return error('bad request', 400)
    # PATCH only touches the fields that were actually sent
    if 'note' in data:
        obj.note = data['note']
    if 'favorite' in data:
        obj.favorite = bool(data['favorite'])
    obj.save()
    return JsonResponse(obj.to_dict())

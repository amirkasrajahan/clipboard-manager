from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from clipboard.models import ClipboardItem

# (text, note, favorite, minutes ago)
DEMO_ITEMS = [
    ('https://docs.djangoproject.com/en/stable/', 'Django docs', True, 3),
    ('git checkout -b django-backend', '', False, 12),
    ('SELECT * FROM clipboard_item ORDER BY timestamp DESC LIMIT 50;', 'what the history view runs', False, 45),
    ('Meeting moved to Thursday 3pm, room B12', '', False, 130),
    ('python manage.py makemigrations && python manage.py migrate', 'after changing models.py', True, 300),
    ('npm run electron-dev', '', False, 1500),
    ('def fizzbuzz(n):\n    return "Fizz" * (n % 3 == 0) + "Buzz" * (n % 5 == 0) or str(n)', 'one-liner for the interview', True, 2900),
    ('amir@example.com', '', False, 4300),
]


class Command(BaseCommand):
    help = 'Fill the clipboard history with demo items (safe to re-run; existing text is skipped).'

    def add_arguments(self, parser):
        parser.add_argument('--clear', action='store_true', help='delete ALL existing items first')

    def handle(self, *args, **options):
        if options['clear']:
            deleted, _ = ClipboardItem.objects.all().delete()
            self.stdout.write(f'Cleared {deleted} existing items.')

        now = timezone.now()
        created = 0
        for text, note, favorite, minutes_ago in DEMO_ITEMS:
            _, was_created = ClipboardItem.objects.get_or_create(
                text=text,
                defaults={'note': note, 'favorite': favorite,
                          'timestamp': now - timedelta(minutes=minutes_ago)},
            )
            created += was_created
        self.stdout.write(self.style.SUCCESS(
            f'Seeded {created} new items ({len(DEMO_ITEMS) - created} already existed).'))

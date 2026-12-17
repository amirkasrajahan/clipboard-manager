from django.db import models
from django.utils import timezone


class ClipboardItem(models.Model):
    text = models.TextField()
    timestamp = models.DateTimeField(default=timezone.now)
    note = models.TextField(blank=True, default='')
    favorite = models.BooleanField(default=False)
    # what the card holds; every existing row is text. image/pdf arrive with file support
    type = models.CharField(
        max_length=10,
        choices=[('text', 'Text'), ('image', 'Image'), ('pdf', 'PDF')],
        default='text',
    )

    def to_dict(self):
        return {
            'id': self.id,
            'type': self.type,
            'text': self.text,
            'timestamp': self.timestamp.isoformat(),
            'note': self.note,
            'favorite': self.favorite,
        }

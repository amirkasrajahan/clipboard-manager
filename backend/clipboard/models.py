from django.db import models
from django.utils import timezone


class ClipboardItem(models.Model):
    text = models.TextField()
    timestamp = models.DateTimeField(default=timezone.now)
    note = models.TextField(blank=True, default='')
    favorite = models.BooleanField(default=False)

    def to_dict(self):
        return {
            'id': self.id,
            'text': self.text,
            'timestamp': self.timestamp.isoformat(),
            'note': self.note,
            'favorite': self.favorite,
        }

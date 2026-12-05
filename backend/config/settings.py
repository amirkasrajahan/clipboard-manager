import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# ponytail: dev-only fallback key; set DJANGO_SECRET_KEY if this ever leaves localhost
SECRET_KEY = os.environ.get('DJANGO_SECRET_KEY', 'dev-only-insecure-key')
DEBUG = os.environ.get('DJANGO_DEBUG') == '1'
ALLOWED_HOSTS = ['localhost', '127.0.0.1', 'testserver']

# Bare-bones on purpose: a JSON API with no admin, sessions, auth or CSRF.
# Add django.contrib.* back when a feature needs it.
INSTALLED_APPS = ['corsheaders', 'clipboard']
MIDDLEWARE = ['corsheaders.middleware.CorsMiddleware']
TEMPLATES = [{
    'BACKEND': 'django.template.backends.django.DjangoTemplates',
    'APP_DIRS': True,
}]
ROOT_URLCONF = 'config.urls'
APPEND_SLASH = False

CORS_ALLOWED_ORIGINS = ['http://localhost:3000']  # only the React dev server

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': os.environ.get('DATABASE_PATH', BASE_DIR / 'db.sqlite3'),
    }
}
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'
USE_TZ = True

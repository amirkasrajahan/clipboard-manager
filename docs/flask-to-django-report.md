# Flask → Django backend migration report

Branch: `django-backend` (branched from `add-flask-migrate` at `a6b9a52`).
The HTTP API the frontend sees is unchanged: same URLs, methods, JSON shapes, status codes and port (5001).

## Commits

| Commit | What |
| --- | --- |
| `00d43eb` | Remove Flask code and Flask-Migrate; add Django project (`config/`, `clipboard/`), `ClipboardItem` model, `0001_initial` migration |
| `79aa6e1` | Views and URLs for `/history`, HTML history page, Django `TestCase` suite |
| `7811dd3` | `seed` management command |
| `5fbd125` | README and `run-app.command` updated |
| `afa3158` | Frontend comments reworded (no behavior change) |

## Structure

| Flask | Django |
| --- | --- |
| `backend/main.py` (app, model, routes, error handlers, entry point) | `manage.py` (entry point) |
| | `config/settings.py`, `config/urls.py`, `config/wsgi.py` (project config) |
| | `clipboard/models.py` (model), `views.py` (logic), `urls.py` (routes) |
| | `clipboard/templates/clipboard/history.html` (new HTML page) |
| | `clipboard/management/commands/seed.py` (new) |
| `backend/test_main.py` (pytest) | `clipboard/tests.py` (Django `TestCase`) |
| `backend/migrations/` (Alembic: `env.py`, `alembic.ini`, ...) | `clipboard/migrations/` |
| `backend/requirements-dev.txt` (pytest) | removed; Django ships its own test runner |

## Dependencies

| Before | After |
| --- | --- |
| Flask 3.1.3, Flask-SQLAlchemy 3.1.1, flask-cors 6.0.5, Flask-Migrate 4.1.0 (+ SQLAlchemy, Alembic, Werkzeug, Jinja2, ...) | Django 6.1.x, django-cors-headers 4.9 (+ asgiref, sqlparse) |
| pytest 9.1.1 (dev) | none |

No Django REST Framework: the views are plain `JsonResponse` functions, which is enough for 4 endpoints.

## Route mapping

| Request | Flask | Django |
| --- | --- | --- |
| `GET /history` | `get_history` | `views.history` (JSON for the app; styled HTML if `Accept: text/html`) |
| `POST /history` | `add_item` | `views.history` |
| `PATCH /history/<id>` | `update_item` | `views.item` |
| `DELETE /history/<id>` | `delete_item` | `views.item` |

Django is stricter about structure: one URL pattern maps to one view, so `history` and `item` branch on `request.method` (guarded by `@require_http_methods`). `APPEND_SLASH = False` keeps `/history` working without a trailing slash. `@csrf_exempt` is on both views, and the CSRF/session/auth middleware is not installed at all, because this is a cookie-less JSON API for a local app.

## Behavior differences (intentional or incidental)

| Area | Flask | Django |
| --- | --- | --- |
| `timestamp` format | naive, e.g. `2026-11-28T15:54:18.788404` | timezone-aware, e.g. `2026-11-28T15:54:18.788404+00:00`. `new Date()` in the frontend now parses it as UTC; the naive string used to be read as local time, so "x minutes ago" was off outside UTC |
| Primary key type | `Integer` | `BigAutoField` (64-bit). Invisible in SQLite |
| Column nullability | `timestamp`, `note`, `favorite` were nullable | all `NOT NULL` with defaults |
| Malformed JSON body | Flask error handler → `{"error": "bad request"}` 400 | handled in `parse_json` → same response |
| JSON body that isn't an object (e.g. `[]`) | not handled | 400 `bad request` |
| Wrong HTTP method (e.g. `PUT`) | HTML 405 | empty 405 (Django) |
| 404 for unknown URLs | JSON via `errorhandler(404)` | JSON via `handler404`, but only when `DJANGO_DEBUG` is off (debug mode shows Django's HTML 404 page) |
| Item not found (PATCH/DELETE) | `get_or_404` + error handler | view returns `{"error": "not found"}` 404 directly, so it is JSON in debug mode too |
| CORS | `CORS(app, origins=[localhost:3000])` | `CORS_ALLOWED_ORIGINS = ['http://localhost:3000']`, also allows `PATCH`/`DELETE` preflight (checked with curl) |
| Debug flag | `FLASK_DEBUG=1` | `DJANGO_DEBUG=1` |
| Secret key | not needed | `DJANGO_SECRET_KEY`, with an insecure dev default (marked `ponytail:` in settings) |
| Allowed hosts | n/a | `localhost`, `127.0.0.1`, `testserver` |
| `/history` in a browser | raw JSON | styled page: stats pills, favorite highlight, notes, "x ago", dark mode, escaped HTML |

Unchanged: validation order and messages (`text must be a string`, `text is too long` over 10,000, `text is required`), strip-before-validate, newest-first with a 50-item cap, duplicate text bumps the existing row (200) instead of inserting (201), PATCH only touches fields that were sent, DELETE returns `{"deleted": id}`.

## Migrations

| | Flask-Migrate (Alembic) | Django |
| --- | --- | --- |
| Setup | `flask db init` created `backend/migrations/` (`env.py`, `alembic.ini`, `script.py.mako`) | built in; `clipboard/migrations/` created by `makemigrations` |
| Revision | `a870818aa7af_create_clipboard_item_table.py` (generated but never committed; only `db init` was) | `0001_initial.py` |
| Create schema | `flask db upgrade` | `python manage.py migrate` |
| After a model change | `flask db migrate -m "..."` then `flask db upgrade` | `python manage.py makemigrations` then `migrate` |
| Version tracking | `alembic_version` table | `django_migrations` table |
| Table name | `clipboard_item` | `clipboard_clipboarditem` (Django's `<app>_<model>` default) |
| DB file | `backend/instance/clipboard.db` | `backend/db.sqlite3` |

`0001_initial` creates the same five columns (`id`, `text`, `timestamp`, `note`, `favorite`) with the nullability and key-type changes listed above. `makemigrations --check` reports no pending changes.

**Existing data was not migrated.** The old `clipboard.db` had 0 rows. If you had real history in it, tell me and I'll write a one-off import. The old file is still on disk (git-ignored) and can be deleted.

## New features

- **`/history` HTML page**, Django template language, same URL as the JSON API (content negotiation on the `Accept` header).
- **`python manage.py seed`** adds 8 demo items (stars, notes, timestamps spread over ~3 days). Idempotent by text. `--clear` deletes all items first.

## Tests

| | Before | After |
| --- | --- | --- |
| Framework | pytest + Flask test client, in-memory SQLite | Django `TestCase` + `self.client`, Django creates/destroys a test database per run |
| Run | `pytest -v` | `python manage.py test -v 2` |
| Count | 14 | 17, in 4 classes: `ListHistoryTests`, `AddItemTests`, `UpdateItemTests`, `DeleteItemTests` |
| Seam | HTTP API + CORS | HTTP API only (agreed up front) |

Added: newest-first ordering, text is stripped, exactly 10,000 chars is accepted, malformed JSON gives a JSON 400. Dropped: the CORS test (out of the agreed seam; CORS was checked manually instead). Mutation check: 9 deliberate bugs in `views.py` (cap, ordering, strip, length limit, dedupe, bump, 201 status, PATCH note, PATCH favorite) were each caught by at least one test.

## Other files changed

- `run-app.command`: backend launch is now `python manage.py migrate -v 0 && python manage.py runserver 5001 --noreload`, so the schema is always up to date.
- `.gitignore`: ignores `backend/db.sqlite3` (and still `backend/instance`).
- `README.md`: stack, setup, running, demo data, testing, structure and limitations rewritten for Django.
- `src/App.jsx`, `public/index.html`: comments only (they said "flask").
- Notion "Clipboard Manager: How Everything Works" page: sections 0, 1, 5, 6, 7, 8, 9, 10, 11 updated; new callout at the top and a Flask → Django cheat sheet (section 12).

## Not done / worth knowing

- The full Electron + React app was not run against the Django backend; the API was checked with the test suite, curl (including a CORS preflight) and a browser view of `/history`.
- Not installed on purpose: Django admin, auth, sessions. Add them when a feature needs them (the admin is a quick way to edit items by hand).
- Notion: the "Placement Applications" pages and "My Story — Interview Prep" still describe the project as a Flask API with pytest. I didn't touch them since they are tailored application text.
- Notion section 10 still lists two rough edges that the code fixed before this migration (a stale `App.jsx` port comment, and "delete has no error handling"). Left as is.
- Nothing is merged: `django-backend` is pushed, no PR opened.

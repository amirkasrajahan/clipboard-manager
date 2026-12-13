# Clipboard Manager

A desktop clipboard history manager. Runs in the background, watches the system
clipboard, and keeps a searchable history — with notes, favorites, and a
scratchpad for combining multiple copied snippets into one block of text.

Built with Electron + React on the frontend and a small Django + SQLite backend
for persistence.

<img src="docs/screenshot.png" alt="Clipboard Manager screenshot" width="400">

## Features

- **Auto-tracking** — polls the system clipboard every second and saves new
  copies automatically. Re-copying something already in your history bumps it
  back to the top instead of creating a duplicate entry.
- **Search** — press `/` to jump to the search box, matches are highlighted
- **Kinds and filters** — every item is labelled Link, Email, Code or Text, and
  the chips under the search box filter by kind (they combine with search)
- **Per-item notes** — attach a note to any entry
- **Favorites** — star items to keep them easy to find
- **Selection mode** — multi-select entries (in click order) and use
  **Add to Bench** to concatenate them into one block of text you can copy out
- **Copy button** — every entry has a Copy button that puts it back on the
  clipboard (the card itself doesn't copy, so you can select its text)

## Tech stack

- **Frontend**: React (Create React App) + Electron
- **Backend**: Django 6, django-cors-headers (plain JSON views, no REST framework)
- **Storage**: SQLite (`backend/db.sqlite3`, created by `manage.py migrate`)

## Running it locally

### Quick start (after one-time setup below)

Double-click **`run-app.command`** in Finder. It starts the backend, waits for
it, starts the React dev server, waits for that, then launches Electron —
closing the app window shuts both servers down automatically.

### One-time setup

**1. Install frontend dependencies**

```bash
npm install
```

**2. Install backend dependencies**

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python manage.py migrate        # creates backend/db.sqlite3
python manage.py seed           # optional: load demo clipboard items
```

### Running manually (what `run-app.command` does, step by step)

**1. Start the backend** (from `backend/`, with `venv` active — runs on
`localhost:5001`)

```bash
python manage.py runserver 5001
```

**2. Start the React dev server** (from the repo root — runs on
`localhost:3000`)

```bash
npm start
```

**3. Start Electron** (from the repo root, once the above two are running)

```bash
npm run electron-dev
```

This launches the Electron window (500x700) pointed at the React dev server.
The backend must be running first — if it isn't, the app still opens but
clipboard history won't persist, and you'll see an error toast at the bottom.

Debug mode is off by default; set `DJANGO_DEBUG=1` before starting the server
to enable it.

Open <http://localhost:5001/history> in a browser for a readable view of your
history. The same URL returns JSON to the app (it checks the `Accept` header).

## Demo data

```bash
python manage.py seed           # add 8 demo items (skips ones that already exist)
python manage.py seed --clear   # wipe ALL items first, then seed
```

## Testing

The backend has a Django `TestCase` suite covering the HTTP API and the `seed`
command. It must reach 100% line and branch coverage.

```bash
cd backend
source venv/bin/activate
pip install -r requirements-dev.txt
ruff check .
coverage run manage.py test
coverage report
```

The frontend tests ([src/App.test.jsx](src/App.test.jsx)) render the whole app
with a fake backend and a fake Electron bridge, also at 100% coverage. The
Electron files in `public/` are not tested.

```bash
npm run test:coverage
```

## Making a change

`main` only changes through pull requests whose checks pass.

1. Start from an up-to-date `main`:
   `git switch main && git pull`
2. Create a branch named `type/short-description`, where type is `feature`,
   `fix`, `test`, `docs`, `ci` or `chore`, for example
   `git switch -c feature/user-auth`
3. Commit, then `git push -u origin HEAD` and open a pull request.
4. CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) checks the branch
   name, lint, missing migrations, backend and frontend tests with coverage, and
   the React build.
5. When everything is green, merge. GitHub deletes the branch.

## Project structure

```
backend/manage.py             Django's command-line entry point
backend/config/               Django settings, root URLs, WSGI
backend/clipboard/models.py   ClipboardItem model
backend/clipboard/views.py    /history (GET/POST), /history/<id> (PATCH/DELETE)
backend/clipboard/templates/  HTML page served at /history to browsers
backend/clipboard/migrations/ database migrations
backend/clipboard/management/ `seed` command for demo data
backend/clipboard/tests.py    Django test suite
backend/requirements.txt      dependencies (requirements-dev.txt adds test tools)
.github/workflows/ci.yml      checks run on every pull request
public/electron.js            Electron main process — clipboard polling, window setup
public/preload.js             IPC bridge exposed to React as window.electronAPI
src/App.jsx                   App state + logic — history, search, selection mode
src/Views/                    History, Favorites, and Concat Bench screens
src/components/               Clipboard item card
run-app.command                One-click launcher (backend + frontend + Electron)
```

## Known limitations

- History is capped at the 50 most recent items — older entries stay in the
  database but aren't shown
- Single device only — nothing syncs across machines
- Schema changes go through migrations: edit `clipboard/models.py`, then run
  `python manage.py makemigrations && python manage.py migrate`
- No admin, auth or sessions yet — add the matching `django.contrib` apps when
  a feature needs them
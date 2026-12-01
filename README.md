# Prof

Django backend with a React + TypeScript frontend built using Vite.

## Repository layout

```text
backend/
  apps/              Django applications and APIs
  prof/              Django settings, URLs, ASGI, and WSGI
  manage.py
  requirements.txt
  .env.example
frontend/
  src/               React application and shared design system
  tests/             Unit and isolated browser tests
  prototypes/        Retained original standalone hero prototype
  package.json
migration/           Supplied design references
```

Local backend data and configuration live in `backend/.env`, `backend/db.sqlite3`, and `backend/media/`. Collected assets go into `backend/staticfiles/`. These files remain ignored by Git. The existing `venv/` stays at the repository root because virtual environments should be recreated rather than relocated.

## Setup

Use Python 3.10+ and Node 22.12+. From the repository root in PowerShell:

```powershell
python -m venv venv
./venv/Scripts/Activate.ps1
pip install -r backend/requirements.txt
```

For a new checkout, copy `backend/.env.example` to `backend/.env` and configure the required integration credentials. Retain your existing `.env` when upgrading. For a new database, run `python backend/manage.py migrate`.

## Development

In one terminal, from the repository root:

```powershell
./venv/Scripts/Activate.ps1
cd backend
$env:VITE_DEV_SERVER_URL='http://127.0.0.1:5183'
python manage.py runserver
```

In a second terminal, from the repository root:

```powershell
cd frontend
npm ci
npm run dev
```

Open [Prof through Django](http://127.0.0.1:8000/). Vite on port 5183 provides development assets and hot reload; Django supplies routes, sessions, CSRF, and bootstrap data.

## Production assets

With the Python environment activated, from the repository root:

```powershell
cd frontend
npm ci
npm run build
cd ../backend
python manage.py collectstatic --noinput
```

Leave `VITE_DEV_SERVER_URL` unset outside development. Django reads the sibling `frontend/dist/.vite/manifest.json`, and WhiteNoise serves built assets under `/static/frontend/`. Run the WSGI or ASGI service with `backend/` as its working directory, using `prof.wsgi:application` or `prof.asgi:application`.

See [frontend setup and verification](frontend/README.md) for checks, and architecture.

## Maintenance

From `backend/`, with the Python environment activated:

```powershell
python manage.py cleanup_company_logos
```

This command evicts company logos unused for 60 days with fewer than five hits. Frequently used logos are retained. Scheduled commands must use `backend/` as their working directory.

## License

MIT

React is the sole application UI. Entry HTML lives in `frontend/templates/`, public assets in `frontend/public/`, and imported assets in `frontend/src/assets/`. Django renders the entry shell for session/CSRF bootstrap; no application page templates or legacy scripts/styles are loaded.

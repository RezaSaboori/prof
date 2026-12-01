# Prof frontend

React owns presentation; Django owns routes, sessions, CSRF, Google sign-in, PIN verification, payments, and durable workflow state. No browser Supabase credentials or JWT token storage are used.

## Development

Use Node 22.12+ and the existing Python environment. From this directory:

```powershell
npm ci
npm run dev
```

Start Django from the repository root in another terminal:

```powershell
$env:PROF_REACT_FRONTEND='1'
$env:VITE_DEV_SERVER_URL='http://127.0.0.1:5173'
venv/Scripts/python.exe manage.py runserver
```

Open **Django's address**, normally `http://127.0.0.1:8000/`. Django supplies the bootstrap JSON, user session, metadata, CSRF token, and explicit route ownership. Vite supplies development modules and hot reload. Do not open the Vite index directly. The shared-component showcase is at `/__components/` with Django DEBUG enabled.

## Production and rollback

Build before collecting static files. Node is needed during the build, not in the running Django worker:

```powershell
cd frontend
npm ci
npm run build
cd ..
venv/Scripts/python.exe manage.py collectstatic --noinput
```

Django reads `frontend/dist/.vite/manifest.json`; WhiteNoise serves built assets under `/static/frontend/`. Leave `VITE_DEV_SERVER_URL` unset outside development. A missing manifest raises a configuration error rather than serving a broken shell. Keep the matching manifest and static assets in the same release; retain previous hashed assets during a rolling release so existing tabs can load their lazy chunks.

Set `PROF_REACT_FRONTEND=0` and restart Django to use the retained Django templates. This does not change models or data. Google OAuth, logout, PIN form POSTs, APIs, and webhooks retain their server URLs. Unknown URLs remain 404. No deployment is performed by this repository change.

## Structure and conventions

- `src/styles/`: authoritative tokens, materials, geometry, page wrappers, and motion. The supplied scrollbar variables are preserved.
- `src/components/ui/`: reusable controls and typed `Surface` geometry/material composition; no domain requests or feature imports.
- `src/layouts/`: site shell, branding, navigation, and footer.
- `src/features/`: landing/hero, dashboard/search/balance, profile/resume/preferences, and jobs/documents. Each feature keeps its API state and styles with its implementation.
- `src/lib/`: bootstrap types, same-origin API client, request lifecycle, and dirty-navigation protection.

Use existing NCIBB tokens and variants. Footer/primary shells use standard 6xl; existing dashboard cards use compact 4xl; profile sections use standard 5xl; large dialogs use compact 5xl. Compute nested corners from painted insets. Geometry does not silently shrink at mobile breakpoints. Keep one measured selection indicator and stable links/inputs across state changes. Reduced motion preserves feedback without spatial travel.

The hero is Prof's original shader/composition with a per-mount lifecycle. Its canvas, listeners, timers, frames, and WebGL context are cleaned up. Preserve its design-canvas measurements separately from ordinary UI spacing.

The UI foundation was adapted from RezaSaboori/NCIBB_website revision `6e558295112c2d63f4f87efcf00e9380d751697f` and the user-supplied migration bundle. Its old Persian defaults have been adapted for Prof; the backend and authentication were not copied.

## Checks

```powershell
npm run build
npm run lint
npm run check:glass-layout
npm test
npm run test:browser
```

The Playwright suite starts an isolated fixture server at `127.0.0.1:18763`. It uses signed test sessions, synthetic user data and in-memory workflow responses, with no external service calls or production database changes. On Windows it uses installed Edge. Elsewhere install Playwright Chromium with `npx playwright install chromium`.

Backend contracts are covered by `python manage.py test apps.core.test_frontend apps.dashboard apps.core.tests`. Browser traces and screenshots belong under `.codex/previews/`; Playwright failure artifacts remain ignored under `frontend/test-results/`.

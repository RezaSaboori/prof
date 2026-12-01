# Prof frontend

React owns presentation; Django owns routes, sessions, CSRF, Google sign-in, PIN verification, payments, and durable workflow state. No browser Supabase credentials or JWT token storage are used.

## Development

Use Node 22.12+ and the existing Python environment. From this directory:

```powershell
npm ci
npm run dev
```

Start Django from the repository root in another terminal (using the existing root virtual environment):

```powershell
$env:VITE_DEV_SERVER_URL='http://127.0.0.1:5183'
cd backend
../venv/Scripts/python.exe manage.py runserver
```

Open **Django's address**, normally `http://127.0.0.1:8000/`. Django supplies the bootstrap JSON, user session, metadata, CSRF token, and explicit route ownership. Vite supplies development modules and hot reload. Do not open the Vite index directly. The shared-component showcase is at `/__components/` with Django DEBUG enabled.

## Production

Build before collecting static files. Node is needed during the build, not in the running Django worker:

```powershell
cd frontend
npm ci
npm run build
cd ../backend
../venv/Scripts/python.exe manage.py collectstatic --noinput
```

Django reads `frontend/dist/.vite/manifest.json`; WhiteNoise serves built assets under `/static/frontend/`. Leave `VITE_DEV_SERVER_URL` unset outside development. A missing manifest raises a configuration error rather than serving a broken shell. Keep the matching manifest and static assets in the same release; retain previous hashed assets during a rolling release so existing tabs can load their lazy chunks.


## Structure and conventions

- `src/styles/`: authoritative tokens, materials, geometry, page wrappers, and motion. The supplied scrollbar variables are preserved.
- `src/components/ui/`: reusable controls and typed `Surface` geometry/material composition; no domain requests or feature imports.
- `src/layouts/`: site shell, branding, navigation, and footer.
- `src/features/`: landing/hero, dashboard/search/balance, profile/resume/preferences, and jobs/documents. Each feature keeps its API state and styles with its implementation.
- `src/lib/`: bootstrap types, same-origin API client, request lifecycle, and dirty-navigation protection.
- `prototypes/prof-hero/`: retained original standalone hero prototype; excluded from application lint and build.

Use existing NCIBB tokens and variants. Footer/primary shells use standard 6xl; dashboard grid cards currently use compact 4xl; profile sections use standard 5xl; large dialogs use compact 5xl. Compute nested corners from painted insets. Geometry does not silently shrink at mobile breakpoints. Keep one measured selection indicator and stable links/inputs across state changes. Reduced motion preserves feedback without spatial travel.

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

From `backend/`, backend contracts are covered by `python manage.py test apps.core.test_frontend apps.dashboard apps.core.tests` with the Python environment activated. Browser traces and screenshots belong under `.codex/previews/`; Playwright failure artifacts remain ignored under `frontend/test-results/`.

React is the sole application UI. Entry HTML lives in `frontend/templates/`, public assets in `frontend/public/`, and imported assets in `frontend/src/assets/`. Django renders the entry shell for session/CSRF bootstrap; no application page templates or legacy scripts/styles are loaded.

### Dashboard grid and cards

`CardGrid` takes maximum `columns` and `mobileColumns` (1–5), `minColumnWidth` (pixels, default 200), and optional `rowHeight` (default `"column"`). It measures its available content width, accounts for gaps, and fits as many columns as possible up to the active maximum. Rows automatically equal one column's width. A numeric row height or CSS length can still override this behavior.

Home allows five desktop columns and two mobile columns at the 960px breakpoint. Columns wrap before shrinking below 200px; when the whole grid is narrower than 200px, one column fills the available width. Card spans are capped to the available column count, so a phone normally uses one column with full-width cards. On a wide desktop, spans are message 2, action 2, balance 1; mobile spans are all 2 where two columns fit. Source order is preserved when wrapping, with no dense backfilling.

`GridCard` takes `size` and `mobileSize` (1–5), `heading`, body children, and optional `footer` and `material`. Cards currently use `container_compact_4xl`; only the keyboard-accessible body scrolls with the shared custom scrollbar. Header and footer remain outside that scrollport. Mobile footer controls share the available width and wrap when needed. Native submit buttons can target body forms using their `form` attribute.

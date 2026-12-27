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
cd backend
../venv/Scripts/python.exe manage.py runserver
```

The local `backend/.env` stores `VITE_DEV_SERVER_URL=http://127.0.0.1:5183`
and `WORKFLOW_WORKER_AUTOSTART=true`. Django starts and stops its local
reconciliation worker with the development server; no additional worker
terminal or per-session environment assignment is needed. Keep Vite running
with `npm run dev`. Production uses built assets and a supervised worker.

Open **Django's address**, normally `http://127.0.0.1:8000/`. Django supplies the bootstrap JSON, user session, metadata, CSRF token, and explicit route ownership. Vite supplies development modules and hot reload. Do not open the Vite index directly. The shared-component showcase is at `/__components/` with Django DEBUG enabled.

### Live UI editing

Keep both servers running and edit files in `frontend/src/`. Vite applies CSS
changes immediately and React Fast Refresh updates components, preserving local
state where possible. UI edits do not require `npm run build`, `collectstatic`,
or a Django restart. `npm run build` remains a validation and production step;
its `dist/` output is not the source used by the live development page.

If an edit does not appear:

1. Confirm `npm run dev` is running successfully on port 5183.
2. Confirm `backend/.env` has `DEBUG=True` and
   `VITE_DEV_SERVER_URL=http://127.0.0.1:5183`. Restart Django once after changing
   environment settings, then reload the browser page.
3. Open `http://127.0.0.1:8000/`. The page source should contain
   `http://127.0.0.1:5183/@vite/client` and `/src/main.tsx`. Hashed scripts under
   `/static/frontend/assets/` mean the page is using the production build.
4. Check the browser console for `[vite] connected.` and any module errors.

Django's development server reloads Python changes separately. Backend environment
changes require a restart; some React edits can trigger a full browser reload
instead of preserving component state. Neither requires rebuilding the UI.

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

Choose the baseline inner container size from the parent radius minus the effective painted inset, clamped at zero. When the parent has both a header and a footer, inner containers in its body may use up to two size classes above that baseline. For a standard 5xl parent, subtract the 28px inset from the 48px radius to get the xl baseline. The allowance reaches 3xl, as used by the compact record cards in Education, Certifications, and Experience. Use the selected variant's shared radius and padding.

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

### Container footers

Use the shared `.container__footer` slot. The container variant sets its bottom inset and the shared shell matches that inset above the footer. For intentional spacing between the header and body, set `--container-slot-gap` on the shell. Keep footer-specific CSS for the arrangement of its controls. Document any necessary optical or dock-clearance exception.

### Dashboard grid and cards

`CardGrid` takes maximum `columns` and `mobileColumns` (1–5), `minColumnWidth` (pixels, default 200), an optional `mobileMinColumnWidth` (defaults to `minColumnWidth`), and optional `rowHeight` (default `"column"`). It fits columns to the available content width and accounts for gaps. By default, desktop rows equal one column's width and mobile rows fit their tallest card. A numeric row height or CSS length overrides the fixed row size. Use `growRows` and `mobileGrowRows` to choose content-sized rows at each breakpoint. Search Preferences grows its rows on both and uses the dialog body as its only scrollport.

Content-sized dialogs use natural layout for the entrance. The 200 ms scrim and 120 ms header and footer fades start together. Body content begins a separate 160 ms fade and 4 px rise after 20 ms. The 120 ms close fades the overlay. Keep the glass stationary and its filter values constant, use measured-body mode for explicit content-size transitions, and skip spatial travel for reduced motion.

Home allows five desktop columns at a 200px minimum and two mobile columns at a 132px minimum. The layout switches at 960px. The message and action cards span two columns, and Wallet and Tips each span one. Wallet and Tips share a mobile row with a minimum height of 16rem and scrollable bodies. Source order is preserved when wrapping, with no dense backfilling.

`GridCard` takes `size` and `mobileSize` (1–5), `heading`, body children, and optional `footer` and `material`. Cards currently use `container_compact_4xl`; on desktop, only the keyboard-accessible body scrolls with the shared custom scrollbar. Mobile bodies flow naturally so the row can grow with content. Header and footer remain outside that scrollport. Mobile footer controls share the available width and wrap when needed. Native submit buttons can target body forms using their `form` attribute.


Dashboard scenarios are owned by `DashboardMessageCard` and `DashboardActionCard`; they share the same `useSearchRun` instance. `GridCard` keeps independent `heading`, body children, `footer`, and `material` slots, so a scenario can replace any region or switch to `red-glass` without changing the grid shell. Supply `label` when the header contains controls instead of a visible heading.

Shared `CardHeader` has optional `start` and `end` slots (including a title only on the right, or a button on the left). `CardTitle` supports a decorative emoji and heading level. `CardFooter` supports arbitrary controls and can render a native form; children grow into the free space and wrap. Card header headings and mode tabs use `--font-size-lg` and `--font-weight-semibold` throughout. The action footer uses `NumberStepper layout="arrows"` alongside a growing submit button; the URL input also belongs to this footer. Error acknowledgement stays in the message card, while a status-recovery Retry checks the server without replaying a search.


Card header buttons use `density="header"`: a full glass 32px control. `CardsTabRail` is a standalone header rail with `--font-size-sm` labels, a 32px indicator/tab face, 6px vertical and 16px horizontal label padding (8px added to the previous horizontal inset), and equal 4px outer padding and inter-tab gaps. Its outer height is 40px. `TabRail` is the general component, with 4px vertical and 12px horizontal indicator-label padding (3:1). Both share `GlassTabs`' keyboard, ARIA, scrolling, and measured-indicator behavior. Existing `GlassTabs` consumers use general geometry.

Ordinary card button defaults come from `GlassButtonToneContext` as opaque blue glass; explicit semantic tones remain available. The decorative 32px emoji circle reuses neutral glass and uses the reusable `glass--light` material modifier to keep the light palette, rim, gradient, and shadows in both themes. `FluentEmoji` loads locally bundled Microsoft animated PNGs for greeting (waving hand), error (worried face), completion (party popper), and active search (face with monocle). Reduced motion selects static first-frame PNGs without downloading the animation. Asset sources, pinned revision, resizing details, and MIT license are in `src/assets/fluent-emoji/`. The job-action gear SVG matches the one in GitHub main's original dashboard template.


See [dashboard scenarios](../docs/dashboard-scenarios.md) for all message/action states, retry escalation, shared reset semantics, support links, and backend status-read retry rules. Colored card surfaces default to neutral `.glass` controls.

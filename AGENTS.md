# Prof project conventions

## React migration

The approved React migration takes precedence over the legacy frontend guidance below. Application frontend sources now live in `frontend/`; Django owns authentication, CSRF, APIs, integrations, and durable workflow state. Keep Django sources in `backend/apps/` and `backend/prof/`. Run Django commands from `backend/`; the virtual environment remains at the repository root. Django loads `backend/.env` and reads the sibling `frontend/dist/` build.

Use the NCIBB-derived shared tokens in `frontend/src/styles/theme.css`, materials in `glass.css`, geometry in `containers.css`, and shared components in `frontend/src/components/ui/`. Preserve Prof's composition and expanding navigation islands. Use Inter-based English LTR typography, light theme, and the 960px application breakpoint. The footer uses `container_standard_6xl`.

Feature components own composition and feature hooks own requests. Shared primitives must not import feature code or call APIs. Do not copy glass recipes or introduce another token scale. Keep geometry separate from material. Document intentional clipping and optical spacing exceptions for the glass-layout checker. Follow the supplied container and motion principles; preserve stable controls, focus, interruption, and reduced-motion behavior.

Run the frontend typecheck/build, lint, glass-layout checker, unit tests, browser fixtures, and affected Django tests. See `frontend/README.md` for setup, production assets. Never call live payment or n8n actions just to verify UI. Keep auxiliary captures and notes under `.codex/`.

## Presentation ownership

React is the only application UI. Keep entry HTML in `frontend/templates/`, public assets in `frontend/public/`, and imported assets in `frontend/src/assets/`. Django may render the entry shell and serve built assets; page composition, controls, styles, and client behavior belong to React. Do not restore legacy application templates or a second styling system. Django admin remains a backend management interface. Retired UI sources are recoverable from Git history; local reference copies belong under `.codex/`.

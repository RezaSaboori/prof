# Prof project conventions

## React migration

The approved React migration takes precedence over the legacy frontend guidance below. Application frontend sources now live in `frontend/`; Django owns authentication, CSRF, APIs, integrations, and durable workflow state. Keep backend sources in `apps/` and `prof/`.

Use the NCIBB-derived shared tokens in `frontend/src/styles/theme.css`, materials in `glass.css`, geometry in `containers.css`, and shared components in `frontend/src/components/ui/`. Preserve Prof's composition and expanding navigation islands. Use Inter-based English LTR typography, light theme, and the 960px application breakpoint. The footer uses `container_standard_6xl`.

Feature components own composition and feature hooks own requests. Shared primitives must not import feature code or call APIs. Do not copy glass recipes or introduce another token scale. Keep geometry separate from material. Document intentional clipping and optical spacing exceptions for the glass-layout checker. Follow the supplied container and motion principles; preserve stable controls, focus, interruption, and reduced-motion behavior.

Run the frontend typecheck/build, lint, glass-layout checker, unit tests, browser fixtures, and affected Django tests. See `frontend/README.md` for setup, production assets, and rollback. Never call live payment or n8n actions just to verify UI. Keep auxiliary captures and notes under `.codex/`.

## Legacy frontend (rollback only)

For every UI change, preserve Prof's existing design language. Before editing markup, styles, or interactions, read `.codex/skills/prof-development/SKILL.md` and its relevant references, then inspect the actual route and nearest working component.

For responsive work, also read `.codex/skills/prof-mobile-design/SKILL.md`. For animation, read `.codex/skills/motion/SKILL.md` and the Prof motion reference.

Prof uses Django templates, plain JavaScript, and CSS tokens in `static/css/base.css`; glass materials live in `static/css/style.css`. Reuse existing materials, component geometry, typography, notification dialogs, and state patterns. NCIBB is visual inspiration; its React components, RTL defaults, theme system, and container variants are not Prof APIs.

Keep auxiliary notes, prototypes, and skill resources inside `.codex/`. Edit application sources in `apps/`, `static/`, and `prof/`; `staticfiles/` is generated output. Preserve other work already in the checkout.

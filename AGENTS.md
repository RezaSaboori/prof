# Prof project conventions

For every UI change, preserve Prof's existing design language. Before editing markup, styles, or interactions, read `.codex/skills/prof-development/SKILL.md` and its relevant references, then inspect the actual route and nearest working component.

For responsive work, also read `.codex/skills/prof-mobile-design/SKILL.md`. For animation, read `.codex/skills/motion/SKILL.md` and the Prof motion reference.

Prof uses Django templates, plain JavaScript, and CSS tokens in `static/css/base.css`; glass materials live in `static/css/style.css`. Reuse existing materials, component geometry, typography, notification dialogs, and state patterns. NCIBB is visual inspiration; its React components, RTL defaults, theme system, and container variants are not Prof APIs.

Keep auxiliary notes, prototypes, and skill resources inside `.codex/`. Edit application sources in `apps/`, `static/`, and `prof/`; `staticfiles/` is generated output. Preserve other work already in the checkout.

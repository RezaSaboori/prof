# NCIBB container design principles

Choose a shell type, a size variant, and a surface material. Keep the variant visible in markup or in the component’s `variant` prop. Keep any responsive inset, clipping, or layout exception in the stylesheet for that surface. Geometry comes from [containers.css](../frontend/src/styles/containers.css). Paint comes from [glass.css](../frontend/src/styles/glass.css).

## Measure from the visible surface edge

Measure peer gaps from outer border to outer border. For nested surfaces, measure from the inside edge of the parent border to the outside edge of the child border. Use the fill edge when the surface has no separate stroke. For inset controls, measure the painted pill or circle and check the hit target separately.

Let shadows paint into existing padding, gaps, and gutters. Use the same spacing tokens at every elevation. Choose the material class in markup. The material owns its full outer shadow and inset highlights in `glass.css`.

Use `glass--rim` on transparent glass when it needs the shared specular rim, such as a criteria window nested inside an opal group.

## Choose a size and density

Start with `container_compact_6xl` for criteria builders, dense forms, and dashboards. Use `container_standard_6xl` for primary sections, standalone content cards, and the site footer. Choose a smaller radius for a nested surface based on the distance between the painted edges. Reserve 7xl through 9xl for surfaces that have room for the larger curve and inset.

The radius is shared within each size pair. Each variant sets `--container-radius` and `--container-padding`. The shell uses the padding as its default structural gap. These are CSS pixel values and stay constant across the 960 px breakpoint.

| Compact variant | Standard variant | Radius | Compact padding and gap | Standard padding and gap |
| --- | --- | ---: | ---: | ---: |
| `container_compact_xs` | `container_standard_xs` | 4 px | 12 px | 16 px |
| `container_compact_sm` | `container_standard_sm` | 8 px | 12 px | 16 px |
| `container_compact_md` | `container_standard_md` | 12 px | 12 px | 16 px |
| `container_compact_lg` | `container_standard_lg` | 16 px | 12 px | 16 px |
| `container_compact_xl` | `container_standard_xl` | 20 px | 12 px | 16 px |
| `container_compact_2xl` | `container_standard_2xl` | 28 px | 12 px | 16 px |
| `container_compact_3xl` | `container_standard_3xl` | 32 px | 16 px | 20 px |
| `container_compact_4xl` | `container_standard_4xl` | 40 px | 20 px | 24 px |
| `container_compact_5xl` | `container_standard_5xl` | 48 px | 20 px | 28 px |
| `container_compact_6xl` | `container_standard_6xl` | 52 px | 24 px | 32 px |
| `container_compact_7xl` | `container_standard_7xl` | 60 px | 28 px | 36 px |
| `container_compact_8xl` | `container_standard_8xl` | 72 px | 32 px | 44 px |
| `container_compact_9xl` | `container_standard_9xl` | 84 px | 36 px | 52 px |

Map container radii to the theme scale by value. For example, container 2xl uses `--border-radius-3xl` at 28 px, and 6xl uses `--border-radius-9xl` at 52 px. The last two sizes extend the 64 px theme radius in 4 px steps.

The scale uses a 16 px reference font. To evaluate an intentional exception, start from `max(0.45 × R, 0.75 × F)` for compact or `max(0.60 × R, F)` for standard. Round to the nearest 4 px, with ties upward. Here `R` is the radius and `F` is the font size of the primary functional text. These are NCIBB’s design heuristics. Use the table for implementation. Keep a common inset for mixed type sizes, and use line height and local spacing to separate titles, descriptions, and controls.

## Nest painted surfaces

For circular corners with equal insets on both axes, use `R_child = max(0, R_parent − inset)`. Measure the inset from painted edge to painted edge. Include any border, wrapper padding, or relevant scrollbar gutter that moves the child. Equal insets make the arc centers coincide. When the inset equals the parent radius, the child corner becomes square. When the inset is larger, zero is a fallback radius.

Choose the child’s density for its content. The parent’s inset determines the child’s radius, and the child’s padding determines what fits inside it. For asymmetric insets, inspect each corresponding corner and choose any axis-specific adjustment in the owning stylesheet. Check the rendered result when the available width or height is less than twice the specified radius. The browser can reduce the corner radius to fit. If the target radius falls between named variants, adjust the inset deliberately or calculate the corner locally. A standard 7xl shell has a 60 px radius and 36 px padding, which gives a 24 px child radius.

### Compact inside compact

![Four compact containers with radii of 52, 28, 16, and 4 px. Consecutive insets measure 24, 12, and 12 px. The upper-left corner detail shows the shared center.](assets/containers/nested-compact.png)

Datasaz uses the first three levels. The criteria panel encloses a simple window or advanced group at a 24 px inline inset, and each group encloses mini-windows at 12 px. The terminal `container_compact_xs` illustrates an additional level where there is room. Throughout the desktop scrollport, account for its gutter and transition wrappers when measuring the painted inset. [Criteria styles](../frontend/src/pages/dataset/datasaz/components/step2/step2.css)

### Standard inside standard

![Three standard containers with radii of 52, 20, and 4 px. Consecutive insets measure 32 and 16 px. The upper-left corner detail shows the shared center.](assets/containers/nested-standard.png)

Homepage Services uses the first two levels. A `container_standard_6xl` section with 32 px padding encloses `container_standard_xl` cards. The 4 px terminal surface illustrates where one further standard level fits. Use content directly inside the card when a third painted edge serves no purpose. [Services section](../frontend/src/components/landing/ServicesSection/ServicesSection.jsx)

## Compose the shell and slots

| Type | Use |
| --- | --- |
| `container` | Vertical sections and panels |
| `card_container` | Full-width cards, including `GlassCard` |
| `grid_container` | Painted grids whose tracks come from the component stylesheet |
| `modal_container` | Dialog panels with an independently scrolling body |

Use `container__header`, `container__body`, and `container__footer` for the regions that exist. A heading and optional actions can stand alone. Header-and-body or body-only cards omit the unused regions. The shell supplies the perimeter inset, and the parent layout spaces the populated regions. The footer layout aligns and wraps its own actions.

### React card with three regions

```tsx
import { GlassCard } from "@/components/ui/GlassCard"
import { GlassButton } from "@/components/ui/GlassButton"

<GlassCard
  variant="container_standard_6xl"
  heading={<h2>جزئیات مجموعه داده</h2>}
  footer={<GlassButton onPress={onRequest}>درخواست داده</GlassButton>}
>
  <p>متغیرها و توضیحات مجموعه داده</p>
</GlassCard>
```

For a header-only card, pass `heading` and omit the children and footer. For a body-only card, pass children with the variant. Preserve the appropriate heading level for the page. [GlassCard](../frontend/src/components/ui/GlassCard.tsx)

### Painted grid with a local inset

The footer map keeps the 28 px curve from `container_compact_2xl`. Its frame uses 4 px of padding, so the viewport clips at 24 px. The local override and the viewport calculation share the padding value.

```html
<div class="glass grid_container container_compact_2xl footer-map">
  <div class="container__clip footer-map__viewport">
    <!-- Embed the map inside the viewport. -->
  </div>
</div>
```

```css
/* footer.css */
.footer-map {
  --container-padding: var(--spacing-xs);
}

.footer-map__viewport {
  border-radius: max(0px, calc(var(--container-radius) - var(--container-padding)));
}
```

The viewport inherits the frame’s two geometry values. Calculate the curve on the frame and pass it down if a nested shell declares its own variant and replaces those values. [Footer styles](../frontend/src/components/global/footer.css)

### Dialog with a scrollable body

```tsx
import { ProfileModal } from "@/components/profile/shared/ProfileModal"
import { GlassButton } from "@/components/ui/GlassButton"

<ProfileModal
  isOpen={isOpen}
  onClose={onClose}
  title="جزئیات حساب"
  size="lg"
  variant="container_compact_6xl"
  footer={<GlassButton onPress={onClose}>بستن</GlassButton>}
>
  {accountDetails}
</ProfileModal>
```

`size` controls HeroUI width, and `variant` controls shell geometry. The default material is `.glass-transparent`. The message composer and delete confirmations explicitly use opaque `.glass`. Keep the title and actions accessible while the body scrolls. Leave placement, dismissal, portal or native dialog behavior, and focus return with the dialog API. Keep trigger anchoring and collision handling with the Criteria Preview, Description, and Rule Settings popovers. [ProfileModal](../frontend/src/components/profile/shared/ProfileModal.tsx)

## Keep spacing with its owner

- Put perimeter padding on the shell and use the flex or grid parent’s gap between regions or peer surfaces. For a transparent group of cards, use the spacing scale for the layout gap.
- Keep labels close to inputs, titles close to their descriptions, and icons within their action group. Inputs, tab rails, and the animated mobile menu own their sizing. A dropdown may use the shared shell and set the trigger-matched radius and padding in `inputs.css`.
- Use ordinary logical padding or gap in the owning stylesheet for a one-off adjustment. Override a geometry value locally when the shell and a dependent property need to share it. Recheck the nested radius whenever the painted inset changes.
- Use `container__clip` where media or a reveal needs a hard boundary. Let ordinary card and dialog shells paint through their padding. Apply scroll clipping to the actual viewport, with room for focus rings and material shadows. Let the page layout own the width cap, gutters, and safe areas. [Page layout styles](../frontend/src/styles/page-layout.css)
- For a bounded stack, give `container-scroll-frame` the logical radius. Put `container-scroll-viewport` and `container-scroll-stack` inside it. The viewport borrows `--container-scroll-clearance` from existing room. The stack restores the inset after accounting for classic scrollbar gutters. Set the content limit on the viewport and the structural gap on the stack. Small scroll areas can use `container-scroll-pad` on the viewport.

### Responsive examples

- The site footer keeps a 52 px curve and 32 px block inset and group gap. Its narrow layout reduces the inline inset to 8–16 px to fit its links and newsletter. [Footer styles](../frontend/src/components/global/footer.css)
- Datasaz keeps the same criteria radii and painted insets with internal scrolling on desktop and mobile. The tabs and windows share a scrollbar edge. The 28 px top-level frames use 12 px of paint clearance, and the 16 px advanced-group tab frame uses 8 px. The action circles remain 24 px wide and visibly spaced by 4 px, with independent touch targets. [Criteria styles](../frontend/src/pages/dataset/datasaz/components/step2/step2.css)
- Through 960 px, most dialogs use a local 32 px curve and 16 px padding to leave room for wrapping. User details keep a 56 px curve around the 32 px account group, with 16 px shell padding and 8 px body scroll clearance. Dataset Info stacks its facts and description at an inner width of 42 rem. [Profile modal styles](../frontend/src/components/profile/shared/ProfileModal.css) · [Info modal styles](../frontend/src/components/InfoModal/InfoModal.css)

## Verify the rendered result

Check computed radius, padding, and gap. Measure inside the scrollport to account for any gutter. Test the first and last focusable item, long labels, text reflow, and wrapping at 320 and 390 CSS px, in short landscape, and on desktop. Check both sides of any breakpoint used by the component, including 768 and 960 px where applicable. Test both themes, Persian RTL and Datasaz LTR, touch targets, keyboard focus, and modal dismissal and focus return. Check reduced motion where the component animates.

The CSS check also covers custom wrappers. Put a `glass-layout-clip` comment before a rule that intentionally clips and identify the media, viewport, or transition it owns. Use shared spacing tokens for pixel-based gaps, padding, and margins. Put a `glass-layout-spacing` comment before an intentional literal pixel adjustment and describe its optical purpose. Paint clearance belongs to the shared clip helpers, including when a local variable aliases a paint token.

From `frontend`, run `npm run check:glass-layout`, `npm run build`, and `npm run test:glass-layout` with the development server running. Install the browser binaries with `npx playwright install chromium firefox webkit`. Set `GLASS_LAYOUT_ORIGIN` for a preview or a different server address, or pass a browser name after `--` to run one engine. The checks measure ordinary cards, inset controls, and Datasaz scroll regions in the app. They compare geometry with shadows off and sample the paint in a parent inset and a peer gap. The browser check disables Portal’s decorative WebGL scene to keep headless rendering out of the geometry test.

The supplied *Container radius & padding* specification informed the corner construction and typography examples. The figures in this guide were drawn for NCIBB from the published CSS values.

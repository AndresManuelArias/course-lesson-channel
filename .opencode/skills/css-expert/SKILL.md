---
name: CSS Expert
description: Modern CSS craft for responsive, accessible, polished interfaces (layout, tokens, typography, color, states)
---

# CSS Expert

Use this skill when building or refining UI styling.

## Principles

- **Clarity first:** visual hierarchy, readable typography, consistent spacing.
- **Accessible by default:** visible focus, sufficient contrast, touch targets >= 44px where practical, semantic HTML + CSS.
- **Responsive:** mobile-first, fluid layouts, avoid fixed widths that break small screens.
- **Systematic:** prefer reusable tokens (CSS custom properties) over one-off values.

## Practical guidance

- **Tokens:** define/use `:root` variables for colors, spacing, radius, shadows, font sizes.
- **Layout:** use Flexbox/Grid; avoid brittle absolute positioning for page structure.
- **Typography:** limit font families/weights; use a clear scale and comfortable line-height.
- **States:** style hover, focus-visible, active, disabled, loading, empty, error states.
- **Components:** keep styles cohesive; prefer CSS Modules or scoped styles in Next.js; avoid global leakage.
- **Motion-ready:** use `transform`/`opacity` for animations; never rely on color alone for meaning.
- **Performance:** avoid expensive selectors/effects; prefer simple shadows/gradients.
- **Polish:** subtle borders/radius/shadows, consistent alignment, balanced whitespace.

## Checklist before finishing

- Looks good at mobile and desktop widths.
- Keyboard focus is visible.
- Text contrast is readable.
- Interactive elements have clear affordance and feedback.
- No layout overflow/horizontal scroll from styling.

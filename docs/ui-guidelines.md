# Collabio UI guidelines

Use the existing light and dark theme tokens in `src/app/globals.css`. On a new device Collabio opens in light mode. The user’s saved setting controls subsequent visits. Inter is loaded by `next/font` in the root layout, with the system stack as fallback.

| UI element | Standard |
| --- | --- |
| Surfaces | `--canvas` for the page, `--card` for panels, and `--border` for dividers |
| Text | `--text` for content, `--muted` for secondary text, 12px minimum and 15px base |
| Accent | `--brand` for the primary action, `--on-brand` for its label, and `--brand-soft` plus `--brand-dark` for selected controls |
| Status | Pair `--success-bg`, `--warning-bg`, `--danger-bg`, or `--info-bg` with their matching text tokens. Include a readable label alongside colour |
| Spacing | Use 4, 8, 12, 16, 24, and 32px. The workspace sets its own page gutters |
| Shape | 8px for controls and 12px for cards. Use fully rounded corners for status chips, segmented controls, and the mobile floating action |
| Touch | Give actionable controls a 44px target and form inputs 16px text on mobile |
| Motion | Keep transitions around 150–200ms and provide a reduced-motion path |

## Adding a workspace page

1. Set a descriptive page title. Use a single `h1` with `text-2xl font-semibold`; the Requests page keeps its `h1` visually hidden because the toolbar labels it.
2. Use an existing button, input, or dialog from `src/components/ui`. Use `os-card` for grouped content and put secondary actions in the shared action menu where appropriate.
3. Build a useful empty state and place a `PageSkeleton` in the route’s loading state. Maintain focus order, add accessible names on icon buttons, and use Radix dialogs and menus for modal interactions.
4. Show content in a single column on phones. Use `mobile-table` with labeled cells for secondary tables. Use the Requests mobile card when the whole item opens an action sheet.
5. Check the page in both themes, with keyboard navigation and at 360px and 1440px. Use the existing request, permission, and API flows as entry points.

Use semantic labels and readable states. Keep page chrome and sheets clear of the mobile safe areas provided by `--header-height` and `--mobile-nav-height`.

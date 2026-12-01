# Collabio UI guidelines

Collabio uses warm cream and terracotta in light mode, and warm charcoal in dark mode. Use the existing tokens in src/app/globals.css. Inter is the body font. The --font-heading variable controls the Newsreader page-heading font.

| Element | Standard |
| --- | --- |
| Surfaces | --canvas for pages, --card for panels, --input for fields, and --border for dividers |
| Text | --text and --muted. Base text is 15px with 1.5 line height. Labels are at least 12px |
| Accent | --brand with --on-brand for filled buttons. Use --brand-soft and --brand-dark for selected controls |
| Status | Keep a readable label or accessible text and use the matching success, warning, danger or info tokens |
| Shape and rhythm | 8px controls, 12px cards, and spacing of 4/8/12/16/24/32px |
| Mobile | 44px actions, 16px inputs, and safe-area-aware sheets and navigation |
| Motion | Short transitions and reduced-motion support. Requests uses its established sliding tab motion |

## Adding a page

1. Provide one descriptive heading and one primary action. Use a short description where it helps.
2. Use the shared buttons, fields, dialog and action menu. Use os-card for panels and mobile-table with labeled cells for tables that stack on phones.
3. Add an empty state and a loading skeleton. Give icon actions accessible names and return focus to the original trigger when a dialog closes.
4. Check both themes and keyboard navigation. Use existing permission rules for data access and admin-only navigation.
5. For Requests, use the existing full-width Sent/Received switch, row status controls and Chat launcher. The shared request dialog centers on desktop and fills the screen on phones.

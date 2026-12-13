# Design System

Dark-first; light theme is derived from the same semantic tokens. Shared between web (CSS variables / Tailwind) and mobile (token object).

## Color tokens

| Token | Value | Use |
|---|---|---|
| `bg` | `#0A0A0F` | App background |
| `surface` | `#15151D` | Cards, sidebar, player bar |
| `elevated` | `#1E1E29` | Menus, modals, hover surfaces |
| `text` | `#F4F4F7` | Primary text |
| `muted` | `#9A9AAE` | Secondary text, icons |
| `primary` | `#7C5CFF` | Primary actions, active state, focus |
| `secondary` | `#22D3EE` | Accents, progress, links |
| `gradient` | `linear-gradient(135deg, #7C5CFF 0%, #22D3EE 100%)` | Hero, play button, brand moments |
| `border` | `rgba(255,255,255,0.08)` | Dividers |
| `success` / `warning` / `danger` | `#34D399` / `#FBBF24` / `#F87171` | Status |

Contrast: `text` on `bg` ~17:1; `muted` on `surface` >= 4.5:1; primary buttons use white text on `#7C5CFF` (check >= 4.5:1 for body-size text, else use bold/large).

## Spacing, radii, elevation

- Spacing scale (4px base): 4, 8, 12, 16, 24, 32, 48, 64.
- Radii: `sm 6`, `md 10`, `lg 16`, `xl 24`, `full 9999` (avatars, play button). Cover art `md`, artist images `full`.
- Elevation expressed as surface step (`bg` -> `surface` -> `elevated`) plus subtle shadow `0 8px 24px rgba(0,0,0,.4)` for overlays.

## Typography

Inter (system fallback). Scale: display 32/40 bold, h1 24/32 semibold, h2 20/28 semibold, body 15/22 regular, small 13/18, caption 12/16. Tabular numerals for durations. Single-line truncation with ellipsis for track rows.

## Motion

Durations: fast 120ms, base 200ms, slow 320ms; easing `cubic-bezier(0.2, 0, 0, 1)`. Used for hover, page/panel transitions, queue drawer, mini to full player expansion. Respect `prefers-reduced-motion` (disable parallax/transforms, keep opacity fades).

## States

- **Loading**: skeletons shaped like final rows/cards (shimmer on `surface`); never layout-shifting spinners for lists. Buttons show inline spinner and are disabled.
- **Empty**: icon/illustration, one-line explanation, one primary action (e.g. "Upload music").
- **Error**: inline message with `danger` color, plain-language text from `error.message`, Retry action; page-level error boundary shows request id for support.
- **Processing**: item badge for `PROCESSING` / `FAILED` with retry.

## Core components

Persistent player bar (bottom), sidebar nav, track row, media card, queue drawer, upload tray with per-file progress, modal/sheet, toast, form fields.

## Accessibility

- WCAG 2.2 AA contrast; visible 2px `primary` focus ring with offset on all interactives.
- Full keyboard support: Space play/pause, arrows seek/volume, `/` focus search; logical tab order; no keyboard traps in modals (focus trap + Esc).
- Semantic landmarks, labelled icon buttons, `aria-live` for player/toast updates, slider roles for seek/volume.
- Touch targets >= 44px; Media Session API (web) and lock-screen controls (mobile).
- Never rely on color alone; support reduced motion and 200% text scaling.

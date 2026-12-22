# Equoria Design System — Token Reference

**Created:** 2026-06-09 · **Reviewed:** 2026-08-19 (hand-maintained)
**Canonical source:** `frontend/src/styles/tokens.css`
**Authority:** `PRODUCT.md` → `DESIGN.md` → `tokens.css` → this reference. `DECISIONS.md` governs implementation use but may not redefine the visual system.

> This document is a hand-maintained reference snapshot.
> `tokens.css` is canonical — when in doubt, read the source file.
> Update this document when tokens are added, removed, or re-aliased.
> Historical numbered references to `DECISIONS.md` are retired; use decision
> headings because the 2026-08-19 rewrite changed section numbers.

---

## 1. Semantic Role Tokens

Pure aliases — no new palette values introduced. Every token resolves to an
existing spec token. Defined in the `SEMANTIC ROLE TOKENS` section of
`tokens.css`.

**Derivation rules:**

- `text` → `--status-*` for status roles; `--gold-light` for accent; `--text-secondary` for neutral
- `bg` → `--badge-*-bg` for status roles; `--btn-gold-bg` for accent; `--glass-surface-subtle-bg` for neutral
- `border` → `rgba(R,G,B,0.3)` of the status colour for status roles; `--btn-gold-border` for accent; `--glass-border` for neutral

| Token                   | Resolves to                      | Resolved value                        |
| ----------------------- | -------------------------------- | ------------------------------------- |
| `--role-success-text`   | `var(--status-success)`          | `#22c55e`                             |
| `--role-success-bg`     | `var(--badge-success-bg)`        | `rgba(34, 197, 94, 0.15)`             |
| `--role-success-border` | literal                          | `rgba(34, 197, 94, 0.3)`              |
| `--role-warning-text`   | `var(--status-warning)`          | `#f59e0b`                             |
| `--role-warning-bg`     | `var(--badge-warning-bg)`        | `rgba(245, 158, 11, 0.15)`            |
| `--role-warning-border` | literal                          | `rgba(245, 158, 11, 0.3)`             |
| `--role-danger-text`    | `var(--status-danger)`           | `#f87171`                             |
| `--role-danger-bg`      | `var(--badge-danger-bg)`         | `rgba(239, 68, 68, 0.15)`             |
| `--role-danger-border`  | literal                          | `rgba(239, 68, 68, 0.3)`              |
| `--role-info-text`      | `var(--status-info)`             | `#3b82f6`                             |
| `--role-info-bg`        | `var(--badge-info-bg)`           | `rgba(59, 130, 246, 0.15)`            |
| `--role-info-border`    | literal                          | `rgba(59, 130, 246, 0.3)`             |
| `--role-accent-text`    | `var(--gold-light)`              | `#e8d48b` (12.28:1 on --bg-night-sky) |
| `--role-accent-bg`      | `var(--btn-gold-bg)`             | `rgba(200, 168, 78, 0.2)`             |
| `--role-accent-border`  | `var(--btn-gold-border)`         | `rgba(200, 168, 78, 0.4)`             |
| `--role-neutral-text`   | `var(--text-secondary)`          | `#97a6bb`                             |
| `--role-neutral-bg`     | `var(--glass-surface-subtle-bg)` | `rgba(15, 23, 42, 0.4)`               |
| `--role-neutral-border` | `var(--glass-border)`            | `rgba(148, 163, 184, 0.2)`            |

---

## 2. Text Role Utility Classes

Defined in `frontend/src/index.css` inside `@layer components`.
Replace raw Tailwind palette classes (`text-emerald-400`, `text-white/70`, etc.)
in page and component code.

| Class                  | Token used              | Resolved value          | Notes                                                                              |
| ---------------------- | ----------------------- | ----------------------- | ---------------------------------------------------------------------------------- |
| `.text-role-primary`   | `var(--text-primary)`   | `#dcebff`               | 15.00:1 on --bg-night-sky, AAA — default body text                                 |
| `.text-role-secondary` | `var(--text-secondary)` | `#97a6bb`               | 7.33:1 on --bg-night-sky, AA — supporting text                                     |
| `.text-role-muted`     | `var(--text-muted)`     | `#8c9cb1`               | 6.48:1 on --bg-night-sky, AA — timestamps, metadata (was `#64748b`, 3.81:1)        |
| `.text-role-disabled`  | `var(--text-disabled)`  | `rgba(100,116,139,0.4)` | `--text-muted` at 40% — disabled controls                                          |
| `.text-role-inverse`   | `var(--bg-deep-space)`  | `#0a0e1a`               | Dark text on gold/bright backgrounds                                               |
| `.text-role-link`      | `var(--link-gold)`      | `#c8a84e`               | Inline text links; current `index.css` mapping to `--gold-light` is migration debt |
| `.text-role-danger`    | `var(--status-danger)`  | `#f87171`               | Error messages, destructive labels (6.55:1; was `#ef4444`)                         |

**Token added:** `--text-disabled: rgba(100, 116, 139, 0.4)` in `tokens.css`
(slate-500 `#64748b` at 40% opacity — computed as rgba rather than using
`color-mix` since that function is not yet in use in this project).

---

## 3. Radius Semantic Mapping

Defined in `tokens.css` under `RADIUS TOKENS — Legacy aliases`.

| Token             | Resolves to          | Value    | Applies to                                                               |
| ----------------- | -------------------- | -------- | ------------------------------------------------------------------------ |
| `--radius-badge`  | `var(--radius-sm)`   | `6px`    | Badges, stat bars, small chips                                           |
| `--radius-button` | `var(--radius-md)`   | `12px`   | **Buttons** (changed from `--radius-full`), inputs, selects, small cards |
| `--radius-card`   | `var(--radius-md)`   | `12px`   | Cards                                                                    |
| `--radius-panel`  | `var(--radius-lg)`   | `16px`   | Content panels, framed tools                                             |
| `--radius-modal`  | `var(--radius-xl)`   | `24px`   | Modals, feature/hero panels                                              |
| `--radius-pill`   | `var(--radius-full)` | `9999px` | Avatars, status dots, toggles, true pill controls only                   |
| `--radius-circle` | `50%`                | `50%`    | Circular clipping                                                        |

**Change from prior state:** `--radius-button` was `var(--radius-full)` (9999px pill);
it now resolves to `var(--radius-md)` (12px rounded rectangle) per the
“Shape, action, color, and type” decision.
Pill shape is opt-in via a `pill` prop which uses `--radius-pill` directly.

---

## 4. Conformation Rating Ladder

Defined in `tokens.css` under `CONFORMATION RATING LADDER` (owner request
2026-10-29, Equoria-oxbda). One hue per conformation quality word, read as a
hierarchy. Each word has a text token, a `-bg` token (the hue at 12%) and a
`-border` token (the hue at 30%). Contrast is the text inside its own badge
tint on the conformation card's night-sky ground.

| Word      | Text token                        | Value     | Contrast |
| --------- | --------------------------------- | --------- | -------- |
| Poor      | `--conformation-rating-poor`      | `#ff8080` | 5.85:1   |
| Fair      | `--conformation-rating-fair`      | `#fb923c` | 6.22:1   |
| Average   | `--conformation-rating-average`   | `#facc15` | 8.62:1   |
| Good      | `--conformation-rating-good`      | `#4ade80` | 7.58:1   |
| Very Good | `--conformation-rating-very-good` | `#70b2ff` | 6.13:1   |
| Excellent | `--conformation-rating-excellent` | `#c896ff` | 6.05:1   |

---

## 5. Horse Page

Defined in `tokens.css` under `HORSE PAGE` (Equoria-mz0at.2; Q-DESK-922). Slate
boards, brass plates and lamplight for everything below the stall. Used only by
`horsePage.css` and the horse page's section files. Text on
`--horse-page-slate` is measured at its lightest point, with both lights on.
Gradients are listed by their color stops, top to bottom.

| Token                                | Value                             | Applies to                             |
| ------------------------------------ | --------------------------------- | -------------------------------------- |
| `--horse-page-ground`                | `#0b1322`                         | The quiet slate behind an open section |
| `--horse-page-slate`                 | `#141e34` → `#101a2d` → `#0c1425` | The slate strip under the stall        |
| `--horse-page-lamplight`             | `rgba(255, 170, 72, 0.08)`        | Warm light from the lantern side       |
| `--horse-page-moonlight`             | `rgba(96, 145, 230, 0.08)`        | Cool light from the window side        |
| `--horse-page-well`                  | `#060b16`                         | Cut into the slate: meter tracks       |
| `--horse-page-groove`                | `rgba(3, 6, 14, 0.9)`             | Dark side of an engraved line          |
| `--horse-page-ridge`                 | `rgba(196, 214, 245, 0.14)`       | Lit side of an engraved line           |
| `--horse-page-engraved`              | `0 1px 0 rgba(0, 0, 0, 0.85)`     | `text-shadow` for cut lettering        |
| `--horse-page-field-edge`            | `#6b7f9e`                         | Edge of a field you can type in        |
| `--horse-page-plate`                 | `#233150` → `#151f37`             | Slate plate (ordinary button)          |
| `--horse-page-plate-hover`           | `#2d3e64` → `#1b2745`             | Slate plate, hover                     |
| `--horse-page-plate-pressed`         | `#111a2e` → `#18233d`             | Slate plate, pressed                   |
| `--horse-page-plate-off`             | `#151f37`                         | Disabled plate; hovered choice         |
| `--horse-page-brass`                 | `#f0dc98` → `#d2b25a` → `#b8963f` | Brass plate (the one main action)      |
| `--horse-page-brass-hover`           | `#f8eab6` → `#e2c56f` → `#c8a84e` | Brass plate, hover                     |
| `--horse-page-brass-pressed`         | `#b8963f` → `#d2b25a`             | Brass plate, pressed                   |
| `--horse-page-brass-edge`            | `#6f5a22`                         | Rim of a brass plate                   |
| `--horse-page-brass-ink`             | `var(--bg-deep-space)`            | Lettering on brass                     |
| `--horse-page-measure`               | `1200px`                          | Widest the slate's contents run        |
| `--horse-page-focus-radius`          | `3px`                             | Focus ring on links and choices        |
| `--horse-page-turn-duration`         | `800ms`                           | One turn of a spinner                  |
| `--horse-page-turn-duration-reduced` | `1600ms`                          | The same, under reduced motion         |

---

## Changelog

| Date       | Change                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------ |
| 2026-06-09 | Initial creation (Equoria-o5hub.6 P2.1) — role tokens, text roles, radius mapping          |
| 2026-08-19 | Corrected authority, inline-link token, muted-text guidance, and stale decision references |
| 2026-10-29 | Conformation rating ladder tokens (Equoria-oxbda)                                          |
| 2026-11-03 | Text muted/secondary lifted to pass 4.5:1 on real backdrops (Equoria-oey96.77, q344)       |
| 2026-11-03 | Danger red lifted to `#f87171` for small warning text (Equoria-oey96.78, q344)             |
| 2026-12-21 | Horse page tokens (Equoria-mz0at.2)                                                        |

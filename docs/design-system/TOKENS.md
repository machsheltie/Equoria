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

## 6. Horse Stall

Defined in `tokens.css` under `HORSE STALL` (Equoria-mz0at.12; Q-DESK-922). The
stall at the top of the horse page. Places are shares of the painting, so these
are the numbers to set when the painted stalls arrive (Equoria-uoww); the drawn
room goes then. The files themselves are named in `pages/horse-detail/stallArt.ts`.
Three values below are for phone, tablet and computer. They change at `40rem` and
`64rem`: 640 and 1024px, or later when the player's browser text is larger. Used by `pages/horse-detail/HorseStall.css`; the four signs
(`HorseChapters.css`, Equoria-mz0at.13) borrow the timber, frame and cast shadow.
Slate and brass come from section 5.

| Token                                                                                       | Value                                                         | Applies to                                                               |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `--horse-stall-shape`                                                                       | `3 / 4`; `4 / 3`; `16 / 9`                                    | The painting                                                             |
| `--horse-stall-horse-side-left`, `-side-right`                                              | `4%`, `4%`; `22%`, `22%`; `35%`, `31%`                        | Clear space beside the horse                                             |
| `--horse-stall-horse-ground`, `-horse-height`                                               | by the width, under the back link; `16%`, `68%`; `19%`, `63%` | Where the hooves stand, and the tallest horse                            |
| `--horse-stall-foal-size`                                                                   | `0.72`                                                        | A foal's share of that height                                            |
| `--horse-stall-rosettes-width`, `-right`, `-top`, `-height`, `--horse-stall-rosette-count`  | a 44px row at the top right; shares                           | The rosettes on the wall, and the size of their numbers                  |
| `--horse-stall-bars`                                                                        | top bar and menu ribbon                                       | Kept clear, so the buttons end above the ribbon                          |
| `--horse-stall-below`                                                                       | `16.75rem`                                                    | Phone and tablet: room for plate, tags and buttons                       |
| `--horse-stall-below-tall-door`                                                             | `19.25rem`                                                    | The same on a phone with three tags, a name on two lines, or no name yet |
| `--horse-stall-shadow`, `--horse-stall-glow`                                                | soft ellipses                                                 | Under the hooves; behind the horse                                       |
| `--horse-stall-gold`, `-blue`, `-red`, `-yellow` (`-shade`, `-light`)                       | ribbon colors                                                 | Title, first, second, third                                              |
| `--horse-stall-rosette-middle`                                                              | `#fbf4df`                                                     | Behind the count                                                         |
| `--horse-stall-wall`, `-timber`, `-post`, `-floor`, `-straw`, `-night`, `-gate`, `-lantern` | gradients, one line drawing                                   | The room, drawn until it is painted                                      |
| `--horse-stall-smallest-height`                                                             | `18.75rem`; `20rem`; `25rem`                                  | The room is never lower than this                                        |
| `--horse-stall-lowest-height`                                                               | `16.25rem`                                                    | The same on a phone with that taller door                                |
| `--horse-stall-lowest-height-full-door`                                                     | `15.625rem`                                                   | The same on a low phone with three tags and such a name                  |
| `--horse-stall-plate-image`                                                                 | `none`                                                        | The painted nameplate, when it arrives                                   |
| `--horse-stall-side-wall`                                                                   | gradients                                                     | Plain timber beside a width-limited room                                 |
| `--horse-stall-frame`, `-frame-lit`, `-cast`                                                | woodwork colors                                               | Edges and cast shadow                                                    |
| `--horse-stall-night-glow`, `-lantern-glow`                                                 | soft colors                                                   | Light from the window and lantern                                        |
| `--horse-stall-brass-shine`, `-brass-wash`, `-screw`, `-screw-slot`                         | brass colors                                                  | Nameplate lettering, pencil hover and screws                             |
| `--horse-stall-action-feed`, `-groom`, `-train`, `-tack`, `-show`                           | ochre, red, blue, rust, green                                 | The five button plates (`StallActions.css`)                              |
| `--horse-stall-action-off`                                                                  | `#1c2029`                                                     | A plate that cannot be pressed                                           |
| `--horse-stall-action-words`, `-gilt`, `-edge`, `-light`                                    | cream, gilt, two soft lights                                  | Lettering, edges and shine of a plate                                    |
| `--horse-stall-action-panel`                                                                | gradients                                                     | The red wood behind the five                                             |

---

## 7. Horse Roster

Defined in `tokens.css` under `HORSE ROSTER` (Equoria-1sx3d.4; wireframes F2,
F3, F7). The settings block for the barn on the roster page: approved art
replaces the pieces here, and every size is here. Used only by the CSS in
`pages/stable-roster/`. Slate, engraved lines and plates come from section 5.

| Token                                                                  | Value                                                    | Applies to                                                 |
| ---------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------- |
| `--roster-canopy`                                                      | timber gradient                                          | The beam over each row of bays                             |
| `--roster-post-left`, `-right`                                         | timber gradient                                          | Half a post at each side of a bay                          |
| `--roster-brace`                                                       | timber gradient                                          | The corner between post and canopy                         |
| `--roster-sill`, `--roster-sill-edge`                                  | `#16213a` → `#0e172a`, `#7a5636`                         | Solid slate under a horse, for its words                   |
| `--roster-bay-wall`, `-unlit`                                          | boarded gradient                                         | Back wall of a bay, lamplit or empty                       |
| `--roster-board`, `--roster-strap`                                     | `#18233d` → `#0e172a`, leather gradient                  | The hung notice board                                      |
| `--roster-emblem-*`                                                    | line drawings (masks)                                    | The six barn emblems                                       |
| `--roster-emblem-size`                                                 | `15px`                                                   | Emblem size                                                |
| `--roster-fixture-height`                                              | `42px`; `34px`                                           | One barn on the rail; with a mouse from 1024px             |
| `--roster-control-height`                                              | `34px`; `28px`                                           | Mode switch, search, Refine; the same                      |
| `--roster-press-reach`, `--roster-control-reach`                       | `1px`, `5px`; `2px` with a mouse                         | How far a press area passes the drawn edge (44px by touch) |
| `--roster-fixture-gap`, `--roster-gutter`                              | `2px`; `12px`, `18px` from 1024px                        | Rail and row spacing                                       |
| `--roster-pin-top`                                                     | `calc(4.55rem + 2px)`; `calc(5.125rem + 2px)` from 768px | Height of the top bar, where the rail pins                 |
| `--roster-pinned-height`                                               | `136px`, `92px`, `72px`                                  | Rail and utility row, for scroll margins                   |
| `--roster-pinned-shadow`                                               | `0 6px 14px rgba(0, 0, 0, 0.55)`                         | Under the pinned rail after scrolling                      |
| `--roster-column-min`                                                  | `max(8.5rem, 34%)` and down                              | Bays a row: 2, 3, 4, 5, 6                                  |
| `--roster-bay-gap`                                                     | `16px`; `24px` from 1024px                               | Between bays                                               |
| `--roster-canopy-height`, `--roster-post-width`, `--roster-brace-size` | `14px`, `8px`, `12px`; `18px`, `10px`, `16px`            | Timber sizes                                               |
| `--roster-picture-height`, `--roster-sill-height`                      | `132px`, `8.5rem`; `158px`, `5.5rem`                     | Space kept for a horse and its words                       |

---

## 8. Stable Home

Defined in `tokens.css` under `STABLE HOME` (Equoria-7ho8q.5; Q-DESK-922). The
yard's materials, drawn until the approved paintings arrive (Equoria-7ho8q.7).
Used only by the CSS in `pages/stable-home/`. Words sit only on the timber or the
slate, never on the painting: 6.4:1 or better. Where each piece stands is in
`pages/stable-home/yardPlaces.css`. Engraved lines and link styles come from
section 5.

| Token                                                              | Value                                     | Applies to                                                    |
| ------------------------------------------------------------------ | ----------------------------------------- | ------------------------------------------------------------- |
| `--stable-home-top-bar`                                            | `calc(3.45rem + 1px)`                     | Height of the top bar on Home; the wide yard fits below it    |
| `--yard-ground`, `--yard-flower`                                   | `#122d3c`, `rgba(94, 138, 255, 0.75)`     | Grass at night, and the blue flowers in it                    |
| `--yard-boards`, `--yard-roof`                                     | boarded gradients on `#46617c`, `#1a404f` | The stall fronts, drawn until they are painted                |
| `--yard-stall`, `--yard-stall-lit`                                 | boarded gradients                         | Inside a stall, dark or lamplit                               |
| `--yard-timber`, `--yard-timber-edge`                              | `#3a2a1c` → `#2a2018`, `#5d4630`          | Sills, the door's step, the first-visit strip; their worn lip |
| `--yard-post`, `--yard-chain`                                      | timber gradient, `#8b7635`                | What the Stable Rounds slate hangs from                       |
| `--yard-slate`                                                     | `#141e34` → `#101a2d`                     | The Stable Rounds slate                                       |
| `--yard-gilt`, `--yard-silver`, `--yard-bronze` (`-lit`, `-shade`) | `#c8a84e`, `#8f9aa8`, `#a5623a`           | Rank frames: first, second, third                             |
| `--yard-door-glow`, `--yard-spark`                                 | lamplight ellipse, `#f5e6a3`              | The lit door, and the sparks over it                          |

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
| 2026-12-22 | Horse Roster tokens (Equoria-1sx3d.4)                                                      |
| 2026-12-22 | Horse Stall tokens (Equoria-mz0at.12)                                                      |
| 2026-12-22 | Stable Home tokens (Equoria-7ho8q.5)                                                       |
| 2026-12-23 | Stall fits the window height; raw stall colors became tokens (Equoria-mz0at.13)            |
| 2026-12-23 | Stall fits phones and low windows; names never split (Equoria-mz0at.3)                     |

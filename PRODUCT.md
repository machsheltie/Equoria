# Product

## Product Contract

Equoria is a **magical browser-based horse simulation for horsewomen who never grew up and never wanted to**. It is a place to inhabit, not a database to administer. The player should feel that she has returned to her horses and her world—not opened business software with horse nouns pasted over it.

This is durable product truth. For any player-facing work, the product identity and experience rules in this file govern before implementation convenience, installed packages, reusable component APIs, generic design-system advice, or an agent's personal taste.

**The core ruling:** every route must have an experiential concept beyond “the standard Equoria page containing this feature's data.” A technically correct screen that feels like a dashboard, admin console, CRM record, commerce backend, or tax SaaS is a product failure.

## Platform

web

## Delivery Context

- Browser-based responsive web game built with React 19, TypeScript, and Vite.
- Phone and desktop are both first-class. Neither is a reduced courtesy version.
- There is no native app and no app-store presence.
- Near-term users are closed-beta testers exercising real UI against the real backend.

## Player and Promise

The creative center is adult horse-girl escapism: collecting, dreaming, breeding, naming, raising, competing, decorating, discovering, and becoming emotionally attached to horses across generations. The game welcomes other players, but it does not dilute this point of view to resemble a neutral productivity product.

Three player motivations coexist:

- **Strategic Breeder** — plans pairings across generations; genetics is the reason she is here.
- **Competitive Player** — trains, enters shows, and builds a winning legacy.
- **Collector / Builder** — curates rare traits, beloved horses, staff, and stable prestige.

The player promise is **a bloodline with a story that she can trace back to her choices**. The interface must keep mechanical depth legible without making the horse feel like a row in a database.

## World and Emotional Target

“Celestial Night” and the creative north star **“The Enchanted Equestrian Night”** are binding. Equoria is a beautiful horse world after dusk: moonlit barns, warm shop windows, mountain valleys, horse constellations, luminous plants, lantern light, painterly scenery, and small touches of wonder in recognizable equestrian life.

Required emotional qualities:

- **Wonder** — selective discoveries, reveals, and quiet surprises.
- **Beauty** — deliberately art-directed composition that rewards looking.
- **Warmth** — inviting, humane, and emotionally alive despite the night palette.
- **Whimsy** — sophisticated horse-girl delight, never corporate neutrality.
- **Specificity** — breeding feels like breeding; the arena feels like an arena; the stable feels inhabited.
- **Attachment** — horses are companions, characters, and family lines before they are stat containers.

Equoria is not medieval fantasy, a fantasy RPG, a historical reenactment, a luxury equestrian brand, or a children's toy. “Not an RPG” does not mean “not magical.” “For adults” does not mean sterile, minimal, or joyless.

## Core Simulation

Equoria is a horse breeding, raising, training, staffing, competition, and stable-management simulation. Players breed with a multi-locus genetics model, discover epigenetic traits through care, train under real cooldowns, hire grooms/riders/trainers, enter shows, trade, and reinvest winnings.

The core loop is **breed → raise → train → compete → reinvest**, played over game-years rather than minutes.

- 7 real days (Eastern calendar days) = 1 game year.
- Training has a global 7-day cooldown: one discipline per horse per week.
- Breeding has a one-game-year cooldown per dam.
- Horses compete from ages 3–20 and retire at 21.
- Server-side jobs on the owner's Eastern time (America/New_York, following daylight saving) govern aging, cooldowns, payroll, and shows; device clocks do not.
- Genetics genuinely computes per-locus outcomes, lethal-combination filtering, and renormalized probabilities.
- Epigenetic traits emerge from how a foal is raised rather than being mere flavor rolled at birth.
- Competition outcomes must reward the horse the player bred and developed: relevant stats, training, traits, tack/care, and staff should matter. Luck may create suspense between near peers; it must not erase earned differences or make breeding and training decorative.

### Economy and show rulings

These are explicit owner decisions, not suggestions inferred from an old balance review. Changing them requires a fresh owner ruling and coordinated source, test, and product-document updates.

- A new account starts with **10,000 gameplay coins**. The weekly Bank claim is **5,000 gameplay coins**.
- Do not invent a system conception fee, horse-market listing fee, sale commission, or stud-fee house cut. A horse's sale cost is the seller's chosen price. Cross-owner breeding uses the player's chosen stud fee when that system is available; breeding horses already owned by the same stable remains free.
- A show creator may enter her own horses. This is intended play, not an abuse condition to “correct.”
- Equoria has no single active horse, companion relationship meter, chapter structure, or Stable quest progression. A player may concurrently manage 5–200+ horses.
- A horse may enter as many qualifying shows as its owner chooses in up to three disciplines at a time, and a player may manually enter hundreds of shows in a night. Competition eligibility belongs to the selected show's discipline, level, age range, and rules.
- Organization may accelerate discovery, but meaningful horse work remains player-performed. Do not add batch feeding, grooming, shoeing, veterinary care, training, breeding, selling, or show entry.
- Detailed old proposals about re-pricing, new gates, bound currency, salaries, marketplace expiry, scoring pipelines, or alternate progression curves are not approved merely because they appear in an audit or formula document.

## The Returning-Player Ritual

Equoria is checked into for 15+ minute sessions several times a week. The opening question is not “which module do you want?” It is “what happened to my horses while I was away, and who needs me now?”

Changes such as aging, care, completed training, show results, foaling, trait discovery, and payroll should be presented as events in the player's stable life. Do not turn the arrival experience into a KPI strip, notification center, or right-hand business-intelligence rail.

For Stable specifically, the returning-player ritual is intentionally bounded: atmosphere first; the separate Horse Roster gateway second; Last Night's Standouts as a three-horse celebration; then one integrated Stable Rounds marker for Requires Care, Can Train, and Breedable Mares. Stable Home does not attempt to summarize every system.

## Experience Architecture

### World before modules

Stable, Arena, Breeding Hall, marketplace, shops, clinic, farrier, and World are places. Navigation may remain efficient, but it must frame movement through a world rather than expose fourteen flat peer modules in an admin sidebar. Currency, messages, and alerts are discreet game HUD information, not account-management chrome.

### Horses before records

The horse is the visual and emotional subject. Portrait, name, condition, identity, and current state lead. Lineage, genotype/phenotype, care history, training, and competition records remain available, but completeness of the dossier must not dominate identity. Attachment comes from ownership, history, artwork, lineage, and player choices—not from an invented relationship meter.

### Story before summary metrics

Prefer “Moonflower placed second at Halcyon Downs” to “Podiums: 1.” Prefer a lineage, season record, care journal, stable activity, or recent event to anonymous KPI tiles. Summary numbers may support a composition; they may not become the composition.

### Context before global surveillance

Surface urgent care, cooldowns, risks, and costs beside the relevant horse or decision. Do not keep every system visible at all times merely because an app shell has room for it.

### Artwork as composition

Environment artwork is not wallpaper beneath generic software. Respect its focal regions and compose content around buildings, paths, paddocks, horses, open sky, warm windows, and safe reading zones. Deliberately open, beautiful space is useful space.

### Approved global navigation

The persistent primary navigation is a five-realm bottom travel ribbon: **HOME, WORLD, COMMUNITY, MARKETPLACE, and COMPETE**. These are category controls that reveal labeled destination menus, not five placeholder pages. Selecting a destination travels in one step and dismisses the submenu.

- HOME is a submenu title—not a page and not Stable—and contains Profile, Avatar, Stable, Inventory, and Bank.
- WORLD begins with the optional clickable Equoria Town map and also provides direct travel to Veterinarian, Feed Shop, Tack Shop, Training Center, Breeding Specialist, and Leathersmith. **Training Center is where players actively train horses.**
- MARKETPLACE contains Horse Trader, Horse Marketplace, Grooms for Hire, Riders, and **Trainers for Hire**. Trainers are hireable staff with different skillsets; they are not the Training Center and must not be merged with it.
- The centered EQUORIA wordmark is noninteractive.
- Coins/Bank, the labeled Equoria Chronicle, notifications, settings, and logout belong to the compact top HUD.
- No sidebar, hamburger, all-purpose drawer, or disguised mobile menu replaces this model.

## Structural Anti-SaaS Rules

The dominant SaaS grammar is forbidden as a default:

> persistent admin sidebar → account top bar → generic page header → KPI tiles → peer tabs → filter panel → card grid/table → generic centered modal → utility rail

Changing this grammar to navy and gold does not make it Equoria. Adding horse icons, magical copy, scenic wallpaper, glass, or glow does not rescue it.

- No universal dashboard shell with simultaneous sidebar, sticky account bar, utility rail, footer, and floating actions.
- No route-template monoculture built from `PageHeader + Tabs + Surface/Card grid`.
- No default KPI strips, bento grids, analytics summaries, or one-rounded-rectangle-per-thought composition.
- No database-entity/CRM treatment for horses, staff, clubs, or player identity.
- No interchangeable pages where only the title, icon, and API payload change.
- No generic modal choreography for emotionally important game events.
- No dense filters or account-management controls as the first impression of a place.
- No tiny uppercase labels, status pills, charts, or Lucide icons as the primary source of visual identity.
- Do not cover artwork uniformly with panels. Containment must have a semantic reason.

Reusable primitives are allowed; reusable page sameness is not. A shared accessibility behavior may underpin compositions with very different silhouettes.

## Canonical Experience Directions

These are steering examples, not complete wireframes:

- **Stable Home:** the approved **Lantern Honors Yard** direction—an inhabited scenic arrival with a luminous doorway into the separate Horse Roster, exactly three recent nightly standouts, and one integrated Stable Rounds marker. It has no active companion, relationship system, chapters, action-tile grid, horse-card dashboard, or summary aside.
- **Horse Roster:** a separate collection surface. Portrait mode is the new-player default and protects horse art, identity, sex, age, breed, and concise Care/Training/Breeding states. Player-selected Ledger mode owns dense sortable comparison. Automatic barns and a compact sticky barn rail keep 5–200+ horses navigable without bulk action.
- **Horse detail:** a horse-led portrait or environmental composition with distinct information sections such as Career, Bloodline, Genetics, and Care—not a CRM header, six stat tiles, and thirteen peer tabs.
- **Breeding:** a pairing tableau with mare and stallion presented together, reached from the horse pages (a stallion's "Breed to X (fee)" button, or a mare's picker) and Marketplace stud search, with the fee on the button and no receipt or confirm page. Inbreeding is shown only before breeding, in the pedigree book and the Breeding Specialist's report. No foal preview or predicted inheritance: breed odds stay secret, and genetics come only from the vet. A new foal's first view is a once-only birth card—not a separate breeding page, two selector cards with compatibility tabs, or a cost modal.
- **Competition:** an arena program or noticeboard, an entry journey, then a podium/reveal with season records available afterward—not filters, equal event cards, KPI results, and report tabs.
- **Marketplace:** an illustrated catalogue or sales-ring experience that presents horses with portrait scale, provenance, temperament, lineage, and seller voice—not commerce-admin tabs, inventory rows, transaction history, and a purchase dialog on arrival.
- **Hall of Fame / achievements:** a commemorative gallery or ceremony—not another repeated card list.
- **Foal birth, rare traits, championships, and major rewards:** authored, bounded game moments centered on the horse or achievement—not toast pills or an ordinary confirmation dialog.

The Stable and Horse Roster bullets above are approved route direction (the earlier BMAD visual brief was retired ahead of the bespoke GUI overhaul under owner ruling `UI-OVERHAUL-2026-12-04`, `Equoria-sjyvs.5`). The remaining bullets are steering examples. Do not clone them mechanically; their common lesson is that each feature earns its own experiential metaphor and composition.

## Frontend Dependency Policy

Installed dependencies describe repository history, **not product permission**.

- **React, TypeScript, and Vite:** implementation foundation; they do not dictate appearance.
- **TanStack Query:** approved for server-state fetching and caching; it has no visual authority.
- **Tailwind CSS:** rejected (owner ruling 2026-10-01), together with its config, `tailwindcss-animate`, and the `class-variance-authority` / `clsx` / `tailwind-merge` helpers. Existing utility classes are legacy migration inventory, not approved styling. New and reworked code is styled with authored CSS that consumes Equoria's tokens in `tokens.css`; do not add new utility classes. Removal is tracked in Equoria-efso8.
- **shadcn/ui and Radix UI:** rejected as Equoria's component strategy or visual/structural default. Do not add, copy, reinstall, or introduce new imports. The shadcn vocabulary (`buttonVariants`, `asChild`, `cn`, the lowercase `components/ui/*.tsx` file set) is legacy inventory under the same removal (Equoria-efso8); do not convert it one-to-one into plain CSS. Use appropriate semantic HTML and the Equoria primitives the owner directs. If complex accessible behavior needs a new dependency or a replacement component, present the options to the user before implementation.
- **`sonner`:** not an approved feedback architecture. Do not use or import it. Routine feedback belongs contextually in the affected workflow or game log; meaningful rewards get authored game moments.
- **Recharts, Chart.js, and `react-chartjs-2`:** not approved for player-facing visualization. Do not use or import them for pedigrees, traits, performance, breeding outcomes, or other game information. Prefer purpose-built HTML, CSS Grid, accessible tables, timelines, ledgers, and inline SVG where the game concept calls for them.
- **Lucide:** utility icon vocabulary only. It may clarify controls but may not carry a page's identity or replace illustration, typography, composition, or game-specific motifs.

The `sonner`, Recharts, Chart.js, and `react-chartjs-2` dependencies and their current consumers are legacy migration inventory/removal candidates, not endorsed architecture. Do not retain or use a package merely because it is installed or already imported elsewhere. Do not replace any rejected library with another premade UI kit or notification/chart package without an explicit user decision.

## Feedback and Irreversibility

Cooldowns, breeding, sales, and money moves deserve a clear cost before commitment. Routine destructive or transactional confirmations may use a restrained accessible dialog. Foal birth, championship results, rare discovery, bloodline milestones, and major rewards require authored presentation. Emotional importance determines choreography.

## Truth, State, and Accessibility

- Loading, error, empty, and success are distinct states. Empty is reachable only through a successful response.
- Retry calls the real refetch path. Never invent placeholder values or treat an error as “nothing here.”
- No mocked primary paths, bypass headers, or fabricated beta-live data.
- Unknown is an em dash or explicit unknown state, never a reassuring fake zero.
- Target WCAG 2.1 AA. Never rely on color alone; preserve keyboard navigation, focus management, announcements, reduced motion, and 44px minimum touch targets.
- Accessibility is a behavioral requirement, not permission to import a generic component system or neutralize the art direction.

## Product Truth and Document Authority

Use this hierarchy when documents disagree:

1. The user's explicit current ruling.
2. `PRODUCT.md` for product identity, player promise, experience architecture, and allowed/rejected product behavior.
3. `DESIGN.md` for the binding Celestial Night visual language, typography, composition, motion, and component expression.
4. Owner-approved route briefs and bespoke visual references for route-specific hierarchy, interaction, responsive behavior, and asset requirements (the earlier BMAD stable brief was retired under `UI-OVERHAUL-2026-12-04`).
5. Current token and motion implementation in `docs/design-system/TOKENS.md` and `MOTION.md`.
6. Narrow implementation decisions that do not conflict with items 1–5.

The following are **historical evidence, not governing design authority**, wherever they prescribe shadcn/Radix, universal FrostedPanel/Card replacement, dashboard shells, standard header/tab/card choreography, aside rails, generic RewardToast, chart libraries, or responsive card grids:

- the archived March 2026 UX specification and its retired shards
- older Epic 22 implementation artifacts
- conflicting portions of `docs/design-system/DECISIONS.md` and component inventories

Existing code is evidence of current state, not proof that its structure is desirable. Do not infer “approved pattern” from repetition; the audit established that repetition is the defect.

## Visual-Change Gate

Before implementing or approving a player-facing route, answer all of these:

1. What is the route's one-sentence experiential concept?
2. What is the emotional or visual subject before the data?
3. How does its silhouette differ from the generic header/tabs/cards template?
4. How does it use the actual scene artwork rather than merely sit on top of it?
5. Which information is contextual, and which can move to a secondary ledger/dossier/drawer?
6. Does any installed library or existing component dictate the design? If yes, redesign from product intent.
7. Does the result create beauty, warmth, wonder, or attachment—not merely avoid violations?
8. On phone and desktop, does the same game experience survive with touch and keyboard access?

If those answers are missing, stop before code. Explore the route, inspect its artwork and real data, propose a specific direction, and get user input when the choice would establish a new visual pattern or replace a rejected component.

## Capabilities and Current Scope

Live product areas include World Hub, Stable, horse/foal detail, Breeding, Training, competitions and conformation shows, leaderboards, grooms/riders/trainers, marketplace, tack/feed shops, Farrier, Veterinarian, crafting, inventory, Bank, Clubs, message board/DMs, Profile, Settings, onboarding, auth, and admin surfaces.

The backend is Express ESM + Prisma + PostgreSQL, versioned at `/api/v1`, deployed to Railway. All player-state mutations must remain transactional.

Premium features are in scope as a future product concern, but there is no approved payment provider, price, tier, entitlement model, or tier name. Do not invent them. In-game currency is gameplay-only and must never use a dollar sign or imply real money.

## Evidence and Assets

Use real assets before generating or fabricating substitutes:

- Location and scene artwork in `frontend/public/images/`, including stable, horse-detail, vet, hospital, farrier, feed, and tack scenes plus the aspect-ratio background set.
- Brand/auth art in `frontend/public/equoriacelestial.png` and `equorialogin.png`.
- Horse, breed, feed, and tack imagery under `frontend/public/images/` and `frontend/public/assets/`.
- Self-hosted Dragon Tales, Basteleur Bold, Basteleur Moonlight, Whisperleaf, Proda Sans, and Artavion Mono fonts.
- Breed/reference data in the runtime source directory `backend/data/breeds/`.

Do not fabricate players, testimonials, reviews, press, prices, app-store availability, achieved metrics, or launch success. PRD numbers such as downloads, ARPU, retention, and test counts are targets unless proven otherwise.

## Product Principles

1. **Horses are the heart; systems support attachment.**
2. **The world is inhabited, not administered.**
3. **Structure creates genre before color does.**
4. **Depth must be legible without becoming business intelligence.**
5. **Every major route needs a specific experiential idea.**
6. **The returning session is the product.**
7. **Respect irreversible choices and tell the truth about state.**
8. **Phone and desktop are one complete game.**
9. **Reuse behavior, not page sameness.**
10. **Equoria is entertainment. Preserve delight.**

## Product Vocabulary

Use the world's own words: Stable Home, Horse Roster, Portrait, Ledger, Stable Rounds, Equoria Town, Chronicle, foal, dam, sire, lineage, genotype, phenotype, locus, epigenetic trait, trait discovery, discipline, cooldown, groom, rider, trainer, payroll, show, conformation show, entry fee, prize, care status, WORLD, and club.

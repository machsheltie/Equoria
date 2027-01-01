# Feed and Pregnancy-Care Contract

- **Status:** Active gameplay contract
- **Updated:** 2026-12-26
- **Origin:** Equoria-3gqg feed-system redesign, implemented in 2026-04

This document preserves the durable player-facing rules that are expensive to
infer from isolated call sites. It is not an implementation plan. Current
source, schema, tests, and API contracts govern technical details; `PRODUCT.md`
and `DESIGN.md` govern presentation.

## Player loop

- The feed shop sells feed into the player's pooled inventory. Buying feed does
  not feed a horse.
- A horse has one persistent equipped feed tier. Equipping is separate from
  buying and feeding.
- Feeding is a deliberate care action from the horse's own context. It consumes
  one unit of the equipped tier. Below Excellent hunger a horse may be fed again
  the same day; at Excellent, once per Eastern game day (see the health contract).
- Running out removes the depleted inventory row and clears that tier from the
  horse. The game must explain that the player needs to buy and equip feed; it
  must not invent units or silently feed the horse.
- Horses aged 21 or older are retired and do not require feeding, except a mare
  still in foal, who is fed like any other horse.
- There is no automatic feeding, scheduled feeding, feed spoilage, or
  per-discipline feed bonus.

The action is transactional. A concurrent double-submit may produce only one
successful daily feed: inventory, `lastFedDate`, stat boost, and pregnancy
counter must succeed or fail together. A feeding belongs to the Eastern day on which
it gets hold of the horse: one that waits past midnight is the new day's feeding, and
so is its herb.

## Feed tiers and stat rolls

Each successful feeding prevents neglect for that day. The non-basic tiers
also have one chance to add one point to one uniformly selected stat from the
canonical ten-stat roster.

| Tier key          | Stat-roll chance | Pregnancy weight |
| ----------------- | ---------------: | ---------------: |
| `basic`           |               0% |                0 |
| `performance`     |              10% |                5 |
| `performancePlus` |              15% |               10 |
| `highPerformance` |              20% |               15 |
| `elite`           |              25% |               20 |

The roster is the ten stats: `precision`, `strength`, `speed`, `agility`,
`intelligence`, `stamina`, `balance`, `flexibility`, `obedience`, and `focus`
(owner ruling CHAT-1208-TEN-STAT; Equoria-10u77.4). `boldness` and `endurance`
are no longer stats (a request naming either is refused with a 400), and
`coordination` is not a horse stat.

## Herbs and supplements

A horse can have one herb or supplement per Eastern day, from any owner, on top of
its feeding (Q-DESK-959 A to 963 A; Equoria-t4ekc.3, .4). Four go with a feeding
(`POST /horses/:id/feed` with `herbItemId`); the Rosehip Treat is given by hand
(`POST /horses/:id/give-treat`). A refusal uses up neither herb nor feed.

| Good                                   | Effect                                                                   | Refused when                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Sweet Clover Bundle                    | hunger rises two levels, at most to Excellent                            | hunger is Excellent or Very Good (one feeding is enough)                                         |
| Golden Oat Tonic                       | that feeding's stat-roll chance is 5 points higher, at most 30%          | never                                                                                            |
| Raspberry Leaf Blend, Mare's Gold Mash | that day's pregnancy weight is 5 or 10 points higher, at most Elite's 20 | not in foal; her seven days are over; Elite Feed equipped; not the mare's first feeding that day |
| Rosehip Treat                          | bond +2, at most 100; not a grooming                                     | the bond is full                                                                                 |

- The day's mark is `Horse.tack.herb.givenOn`, an Eastern day's name. A sale and a
  change of tack keep it, so a new owner cannot give a second one that day.
- The feed and the herb leave the inventory in one write, and the mark is part of
  the feeding's guarded update. When a Blend or Mash is given, that update also asks
  that the mare is still in foal as read: a foaling at the same moment refuses the
  feeding (409 `horseChanged`) and nothing is used.
- `GET /horses/:id/herbs` gives the owner what they hold and why each cannot be
  given now. No answer sends the mark, the stored points or a chance.
- No page uses these routes yet (Equoria-t4ekc.5).

## Health contract

Owner ruling 2026-10-23 (Equoria-u0jop): health is exactly **Excellent, Very
Good, Good, Fair, Bad**. Stored or legacy Poor, Bad and Critical all read as
Bad. `backend/utils/horseHealth.mjs` `healthGradeOf` is the one mapping every
gate, serializer and the show score use (`toHealthWord` words it);
`frontend/src/lib/healthWords.ts` `formatHealth` / `healthLabel` is the one
on-screen formatter.

Health and hunger are two five-word levels (owner ruling 2026-10-23,
Equoria-qwz60). Health comes from Eastern game days since the last vet visit
(`lastVettedDate`):

|                Days | Health      |
| ------------------: | ----------- |
|                 0-7 | `Excellent` |
|                8-14 | `Very Good` |
|               15-21 | `Good`      |
|               22-28 | `Fair`      |
| 29+ or never vetted | `Bad`       |

Hunger comes from Eastern game days since the hunger clock (`hungerSince`, else
`lastFedDate`): 0-2 `Excellent`, 3-4 `Very Good`, 5-6 `Good`, 7-8 `Fair`, 9+ or
never fed `Bad`. Hunger Fair lowers the health shown by one level, hunger Bad by
two; the floor is Bad. A free-form or legacy vet finding in `healthStatus`
(Injured, Poor, Critical, anything that is not Excellent, Very Good, Good or
Fair) reads as Bad. The four good words stored in `healthStatus` no longer
override the vet days. `retired` is a terminal state rather than a health word;
the age rules, not the health gate, refuse a retired horse. A retired mare in
foal keeps a hunger level (her feed health) so a feeding shows; her vet and
displayed health still read `retired`.

Hunger is a fill bar. One feeding raises it one level. Below Excellent the horse
may be fed again and again until it is Excellent (each feeding still consumes a
unit and may roll a stat boost); at Excellent, feeding is once per Eastern game
day. A feeding below Excellent back-dates `hungerSince` to the oldest day of the
next level up; `lastFedDate` always stays the real time of the last feeding.

A horse must be **Fair or better** to breed, train, or enter any show (ridden
or conformation): displayed health Bad blocks all three (`hasBadHealth`).
Next-actions applies the same gate; its vet line reads "<Horse> is in bad health
and needs to be vetted", plus " and fed" when hunger is Fair or Bad. Feeding does
not erase an independent vet problem, and a vet visit does not erase neglect.
The show-score health modifier keyed on the five words reads `horseHealthGrade`
(`backend/modules/competition/rules/healthScoring.mjs`).

A foal is born with its mare's care clocks (`lastVettedDate`, `lastFedDate`,
`hungerSince`); a mare never vetted has a foal never vetted. A Bad vet finding on
the mare makes the foal Bad, without the injury itself (Equoria-oyled). A Fair mare at foaling raises the foal's negative-trait chance by
25%, a Bad mare by 50% (`negativeTraitChanceMultiplier`, applied to the
pregnancy negative-trait chance as it stands).

## Pregnancy-care contract

Gestation lasts seven days. At most one daily feeding on each of those seven Eastern
game days increments `pregnancyFeedingsByTier` for the equipped tier
(same-day catch-up feedings restore hunger without double-counting gestation
days). The breeding day is one of the seven: a feed the mare had earlier that day
counts as soon as she is bred, at the tier of that day's first feed
(`lastFedTier`; Equoria-kwdrn). A feed clock that a time-back moved onto that day is not a
feed (`admin-time-back.md`, Equoria-n7kna). From midnight of the day the foal is due, a mare still
in foal is fed like any other horse and nothing more counts, however late the foaling
job is (Equoria-t7nit). At foaling (`Equoria-6euf8` / BF-13, owner rulings 2026-12-04):

```text
totalFeedings     = sum(recognized tier counts)
divisor           = max(7, totalFeedings)
positiveChance    = (sum(count × tier trait weight [0/5/10/15/20]) + herbPoints) / divisor
birthStatBoostPct = totalFeedings >= 7
                      ? (sum(count × tier stat weight [0/1/2/3/4]) + herbPoints / 5) / divisor
                      : 0
feedQuality       = round(sum(count × tier quality [60/75/85/95/100]) / divisor)
negativeChance    = 0  # fragile comes strictly from inbreeding only, never missed feeds
```

`herbPoints` is one more key in `pregnancyFeedingsByTier`: the points Raspberry Leaf
Blends and Mare's Gold Mashes added, each capped for its own day at what brings that
day to Elite's 20. A herb is not a feeding: `totalFeedings` and `feedQuality` ignore it.

`positiveChance` (percentage points, 0–20) boosts Stage 0 inheritance of the
parents' positive roster traits (never negative traits; hidden traits stay
hidden/inert). Feeding all 7 gestation days awards `birthStatBoostPct` (0–4%
extra inherited birth stat boost in `foalBirthStats.mjs`); any missed day
forfeits the stat boost to 0%. `feedQuality` is derived solely from real
`pregnancyFeedingsByTier` (0 when unfed — no bonus without feeding), while
`horseHealthGrade` governs `negativeTraitChanceMultiplier` and inherited care
clocks. Unknown tier keys and non-positive counts do not contribute, and extra
feedings beyond 7 cannot inflate either average past the top tier.

## Live implementation map

- Catalog and purchase: `backend/modules/economy/feedShop/`
- Daily action: `backend/modules/horses/services/horseFeedService.mjs`
- Giving an herb: the rules in `backend/modules/economy/feedShop/services/herbGiving.mjs`,
  the horse's side and the treat in `backend/modules/horses/services/horseHerbService.mjs`
- Health helpers: `backend/utils/horseHealth.mjs`
- Pregnancy formula: `backend/modules/horses/services/pregnancyBonus.mjs`
- Delayed foaling: `backend/modules/horses/services/foalingService.mjs`
- Schema history: migration `20260430055822_feed_phase_a` and later pregnancy
  migrations. That migration's comment block cites
  `docs/superpowers/specs/2026-04-29-feed-system-redesign-design.md`, a spec
  retired in `fee265d07`; **this document is its successor.** The stale pointer
  cannot be corrected, because Prisma hashes the migration file's raw bytes and
  editing it after it was applied is what broke `prisma migrate dev` for three
  weeks (Equoria-mxftz). Treat the citation as provenance and read this file
  instead. Never edit a file under `packages/database/prisma/migrations/` once
  it has been applied — comments included.
- Frontend formula mirror: `frontend/src/lib/utils/pregnancyChances.ts`

Load this document only when changing or reviewing feed purchase/equipment,
the daily feed action, feed/vet/displayed health, the Fair-or-better health gate,
pregnancy feeding counters, the seven-day foaling window, or the pregnancy
bonus calculation. Do not load it for unrelated horse pages, generic inventory
work, visual styling, or ordinary economy changes.

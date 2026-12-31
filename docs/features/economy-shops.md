# Economy Shops Contract

**Status:** Active contract
**Owner:** Project owner
**Last verified:** 2026-10-23
**Load only when:** changing or reviewing the Bank, the feed, tack, vet or farrier shops, crafting, the player inventory, the coin ledger, or how tack scores in a show
**Do not load for:** horse purchases and sales, stud fees, show entry fees or prizes, grooming, training, or visual design of the shop pages
**Live sources:** `backend/modules/bank/`, `backend/modules/economy/`, `backend/modules/crafting/`, `backend/modules/competition/rules/tackScoring.mjs`, `backend/modules/auth/constants/authConstants.mjs`, `packages/database/prisma/models/competition-economy.prisma` (`UserTransaction`, `SystemAccount`), and the tests beside each module
**Retire when:** the owner replaces the shop economy, or every rule below is enforced by a named executable test

This contract records what the shops do today and the owner rulings that bind
them. It was written from the shipped code on 2026-10-23 (Equoria-oey96.36), so
it describes the game as it runs. Where the code and a ruling disagree, the
disagreement is listed under "Shipped gaps" instead of being smoothed over. It
holds rules, not catalogs: prices, tier tables, service lists and recipe lists
live in the constants named under "Live implementation map", and a copy here
would only drift. The feed tiers, daily feeding, health bands and pregnancy
formula belong to [`feed-system.md`](feed-system.md).

`PRODUCT.md` and `DESIGN.md` govern how any of this is presented. Nothing here
is a layout, a page structure or a copy deck.

## Owner rulings that bind every shop

- A new account starts with 10,000 gameplay coins. The Bank's weekly claim is
  5,000 coins (`PRODUCT.md`, "Economy and show rulings"). A Premium member's
  weekly claim is 10,000 coins (Q-DESK-980).
- There is no system conception fee, listing fee, sale commission or stud-fee
  house cut. Shops are the only places coin leaves the game.
- Meaningful horse work stays player-performed: there is no batch feeding,
  grooming, shoeing, veterinary care or tack buying. Each purchase names one
  horse (or none, for the pooled feed and materials) and happens one request at
  a time.
- Tack in a show (owner rulings 2026-10-23, epic Equoria-k1p62): only a saddle
  and a bridle score, one of each per horse; a discipline saddle or bridle is for
  one discipline only and adds 5 points there and nothing in any other (the four
  driving disciplines wear a harness in the saddle slot, and every one of the 24
  disciplines has one saddle or harness and one bridle); an All Purpose
  saddle or bridle adds 2 in any discipline; the points are flat, not
  percentages, so tack adds at most 10. Decorations never score in a discipline
  show; they only lift the presentation part of a parade score. Traits add
  nothing to a show score.
- Players never see a per-result score breakdown, so no shop screen may promise
  one.

## Rules every spend obeys

- A spend is one database transaction. The coin debit is a guarded conditional
  update (the balance must cover the price at write time), so two requests in
  flight can never take a wallet negative. A shortfall answers 400 and changes
  nothing.
- Every debit is paired with a credit to a system account (`burn` for shops), so
  the sum of player money plus system balances is constant across a spend. An
  unpaired player debit is not expressible through the helper.
- A button charges only the price it shows (Equoria-6ylxn). At the Vet, at Pay Groom
  and Pay Rider, at Train and at Bridleway Clothiers the request carries that
  price; a missing or different one is refused uncharged with 409 `priceChanged`
  and the price now, and the button then shows it. The other shop and fee buttons
  follow with the same check, `economy/services/shownPrice.mjs`.
- Each spend writes the player's ledger row (`debit`, with a category such as
  `feedPurchase`, `tackPurchase`, `vetService`, `farrierService`, `crafting`,
  a description and metadata naming the horse or item) and the paired system
  credit row (the same category with a `Burn` suffix, linked to the player).
  The ledger is a server record; no player page shows it (owner rulings
  Q-DESK-894 and Q-DESK-896).
- A horse named in a request must belong to the caller. A horse that is
  someone else's and a horse that does not exist answer the same 404.
- Spending routes run behind authentication, the financial rate limiter and
  the request validators. A transaction timeout surfaces as a retryable 503, not
  a 500.
- Pooled goods (feed units, crafted items, unattached tack, crafting
  materials) live in the player's `User.settings` document and are changed by
  path-scoped updates inside the same transaction as the coin debit.

## Bank

- The weekly claim credits the caller once per game week. The week turns over
  at 00:00 Eastern on Sunday, the game clock, never UTC. A missed week does not
  roll over.
- The claim is atomic: one conditional update both checks "not yet claimed this
  week" and adds the coins, so a double-submit pays once. The credit has a
  `weeklyReward` ledger row. It is the only coin faucet among these systems and
  has no system-account counterpart.
- A claim-status read says whether the claim is open and, when it is not, when
  it reopens. The Bank page is only this pickup: no balance, coin history or
  receipt (the total is in the top bar). A transaction-history read remains at
  `GET /api/v1/users/transactions` with no player-page reader.

## Feed shop

- Feed is sold in packs of 100 units per tier into one pooled inventory entry
  per tier. Buying feed feeds no horse; equipping and feeding are separate
  player actions owned by `feed-system.md`.
- A purchase must name a catalog tier and a whole number of packs of at least
  one. An unknown tier is 404; a bad pack count is 400.

## Tack shop, inventory and tack in shows

- Tack is bought for one named horse and goes straight onto it: a saddle,
  bridle, halter, saddle pad, leg wraps, reins, girth or breastplate replaces
  whatever occupied that slot, and a decoration is added to the horse's
  decoration list (the same decoration is never added twice).
- The inventory holds what the player owns but has not put on a horse: the
  starter saddle and bridle every account begins with, crafted items, and tack
  handed back to a seller when a horse is sold (shop-bought decorations
  included). Equipping moves an item onto one horse's slot; unequipping or
  removing a decoration returns it to the inventory instead of destroying it.
  An item is on at most one horse at a time.
- Show scoring reads the item standing in the saddle and bridle slots and that
  item's own discipline list: empty means All Purpose. A saddle or bridle that
  an older horse still wears from before the one-discipline ruling keeps working
  as a hidden alias of the first discipline it listed. An id that no longer
  exists scores nothing. Tack points join the base before the percentage
  modifiers. The retired `saddleBonus` and `bridleBonus` numbers are not read
  and `backend/scripts/backfill-tack-rulings.mjs` deletes them from saved
  horses.
- Leg wraps, reins and breastplates are looks only (Q-DESK-899 A): they add no
  points and carry no label. Other tack that does not score (saddle pads, girths,
  the surcingle, crafted blankets, the Snowflake tack) stays in the game marked
  "Coming soon" with no effect text. Every inventory record takes its effect
  fields from the catalogue or recipe (`tackEffectFields`), so stale wording is
  never shown.

## Grooming products

- Coat Oil, Mane and Tail Conditioner, Braiding Bands and Whitener (Q-DESK-975 A) are
  used on a horse, never worn: Equip refuses them and the Equip list leaves them out.
  They are not on sale yet (Equoria-crjaj).
- One use takes one unit and writes the instant to `Horse.tack.groomingProducts` in one
  transaction, the player's User row first and then the horse. It counts on that Eastern
  day and the next six, in Conformation Shows only. The same product is refused until its
  week ends; a refusal uses nothing up.
- Whitener needs a face marking, a leg marking or Body White. A pattern the horse only
  carries never decides it, and the refusal reads the same for every horse.
- A sale leaves the treatment on the horse and the unused products with the seller.
- No answer sends the stored keys or dates. The owner reads the active products and their
  last day; a visitor reads their lines.

## Crafted goods on a shop's shelf

- A player puts a crafted piece on the shelf of its one home shop at a whole
  price they name, from 1 to 9,999,999 EQ, and takes an unsold piece back at any
  time (Q-DESK-951 B, 955 A, 996 A, 1000 A). Listing moves no coins. The Tack
  Shop page shows its shelf and the sell counter (Equoria-8o83w.3).
- Buying names one piece. In one transaction its whole price goes from the buyer
  to the seller (Q-DESK-970 A: no fee, and no system account), the piece goes
  into the buyer's inventory and its row leaves the shelf. Deleting that row is
  the claim: a second buyer or a second click is refused and no coin moves.
- A listed piece never changes its price; one put back at another price is a new
  piece. So the piece a button names is also the price it showed. The page sells
  nothing until the shelf has been read again after a press, and ignores the later
  clicks of a double click: the next piece on the button may cost more.
- The seller gets one notice, `shopGoodSold`: the good, the shop and the price,
  never the buyer. The buyer's coin history does not say who sold the piece, nor
  the seller's who bought it: the ledger keeps `counterpartyId`, the history read
  leaves it out.
- A recipe with pieces on the shelf cannot simply be removed: the shelf would
  hide them, and taking one back would fail. Return them to their sellers first.
- A recipe names the home shop (`homeShop`). Shop tack, event tack, feed, a
  recipe with no home shop and a recipe with a rarity are refused. So is a piece
  a horse is wearing.
- Anyone who owns a piece may list it, whether or not they made it (Q-DESK-999
  A). Each player may have 20 of a good on the shelf (Q-DESK-998 A). Nothing
  expires.
- The piece leaves the inventory in the transaction that puts it on the shelf,
  and comes back as the same piece under a new record id.
- Lock order: User rows in ascending id order, then the piece row. The shelf row
  is never locked. No User row, system account or horse may be locked after a
  piece.
- The read offers the cheapest piece that is not the viewer's own, the one listed
  first at equal prices, and keeps a good in view when none is left (Q-DESK-957
  A, 995 A). It never says who is selling or where a piece came from. A block
  between two players changes nothing, and a frozen or banned player's pieces
  stay on sale (Q-DESK-997 A).
- The Feed Shop's shelf takes the five herbs and supplements a Herbalist makes, at
  set prices: Sweet Clover Bundle 15 EQ, Rosehip Treat 12, Raspberry Leaf Blend
  20, Golden Oat Tonic 35, Mare's Gold Mash 50 (Q-DESK-963 A, 971 A). A listing
  ignores any price sent with it. All five are always in view, also before the
  first is made. Everything else is as for tack: the seller gets the whole price,
  20 of each per player, and any owner may list one, with or without the job. No
  page reads this shelf yet (Equoria-t4ekc.5).

## Vet

- The Vet Clinic offers two services for one horse at a time. A General Health
  Check records the Eastern game date and restores vet health to Excellent.
  It costs 100 coins at Very Good, 200 at Good, 300 at Fair, or 400 at Bad.
  A horse whose vet health is already Excellent cannot buy another check.
- Genetic Testing costs 500 coins and sets `Horse.colorGeneticsTested`. It leaves
  the last vet visit date and vet health unchanged.
- Both services are for horses under 21 and for a mare in foal, who keeps her vet
  care until she foals. The list and the booking use the same rule on the live
  Eastern age; any other horse answers 409 `horseRetired` and nothing is charged.
- The five displayed health bands are Excellent, Very Good, Good, Fair, and
  Bad. Hunger at Fair lowers displayed health one band from vet health, and
  hunger at Bad lowers it two bands, with Bad as the floor. Breeding,
  training, and show entry require displayed health of Fair or better.
  `horseHealth.mjs` and [the feed contract](feed-system.md) define the care clocks.

## Farrier

- The farrier has one action (owner ruling 2026-10-23): once a week the player
  clicks Shoe horse for 50 coins. It records the horse's last-shod date and,
  for now, gives +1 to one random stat. The week is game time (Eastern): a
  horse can be shod again seven Eastern calendar days after its last
  shoeing, enforced in the transaction by a guarded update on the horse row.
- Shoes are for horses under 21, in foal or not. The list and the shoeing use the
  same rule on the live Eastern age; an older horse answers 409 `horseRetired`
  and nothing is charged.
- There are no hoof trims, shoeing tiers, hoof condition, decay job or
  corrective conformation effects.

## Crafting

- The Leathersmith Workshop turns crafting materials plus coins into a tack
  item. A recipe names a minimum workshop tier, a coin cost, a material list and
  the item it yields. The craft fails with 403 below the tier, 400 on a material
  or coin shortfall, and 404 for an unknown recipe.
- The workshop grows by making (Q-DESK-1057 A): after 10 pieces it can make the
  Saddle Pad and after 30 the Precision Bridle, ordinary and themed alike
  (Q-DESK-1074 A). Every piece the player ever made counts, themed ones and
  pieces since sold too. The count is the player's ledger rows of category
  `crafting`, one per finished craft (`workshopGrowth.mjs`); refused crafts, the
  repeat of one press, `craftingFeeBurn`, `craftingMaterials` and `herbMaking`
  never count. A craft counts inside its own transaction, after it has locked the
  player's row. A stored `settings.workshopTier` is only a floor under that and
  no shipped route writes it. A locked recipe carries `piecesToGo`, which the
  page says in words. Until a player can make the Precision Bridle, no open
  recipe uses metal, and the counter says so.
- The Leathersmith sells ordinary materials for EQ at the owner's prices
  (Q-DESK-1059 A): leather 20, metal 20, cloth 15, dye 10, thread 5, up to 99
  of one material at a time. The coins, the ledger rows and the materials move
  in one transaction under the player's User row lock. A purchase carries the
  count the player was shown; when that is no longer the count, it is refused
  uncharged. It also carries a key that names one press of Buy: a repeat of a
  press that was charged is answered as bought and never charged again, even
  after a craft in another tab changed the count. The page keeps the key until
  the shop says it is bought, so a retry sends the same one; it is answered as
  bought also when the material has left sale. For Buy and Craft alike, a kept
  key belongs to one player, and one kept from before a reload does not take the
  next press: when the page already showed what the old press did, the new one
  gets a key of its own. A purchase also carries the
  price of one that the button showed; a missing or different price is refused
  uncharged, and the button then shows the price now. Themed materials are won,
  never sold here. The price is on the Buy button and there is no receipt.
- A craft is one transaction: the coin debit (paired with the `burn` account,
  category `craftingFeeBurn`), the material deduction recomputed from the locked
  row, the new inventory item and the ledger row commit together or not at all.
  Two simultaneous crafts cannot spend the same materials. A craft carries a key
  that names one press of Craft, as a material purchase does: a repeat of a press
  that made its item is answered as made, with the counts of now, and takes
  nothing. The mark is on the player's `crafting` ledger row
  (`metadata.purchaseMark`); a refused or failed craft leaves none, so its key
  still crafts. A page from before the key sends none and crafts as before.
- Each of the four recipes can also be made from one themed material
  (Q-DESK-981 A): Halter 1 piece, Blanket 4, Precision Bridle 5, Saddle Pad 7.
  A themed item takes no ordinary material, costs the same coins, scores exactly
  like the ordinary item and counts as a piece made. No shop takes it
  (Q-DESK-955 A). The pieces are the sum of the player's
  `crafting_material_entries` rows, never `settings.craftingMaterials`. The craft
  carries the count the player was shown; when that is no longer the count, it is
  refused before any coins move. After a lost answer the page sends the same press
  once more and believes the server; it never judges by the counts, which a show
  or another tab changes too. `GET /crafting/recipes` lists them in `themedRecipes`,
  only for materials the player holds.
- Laurel Gold comes from Horse Prestige (Q-DESK-981 A): 3, 5, 7, 10, 15 and 20 pieces
  for Recognized, Accomplished, Distinguished, Elite, Renowned and Legendary. Only the
  overall rank gives it (Q-DESK-1056 A), once per horse at each rank, at most 60 a
  horse. The nightly Prestige job gives it from the permanent rank rows
  (`grantLaurelGold`), never the settlement: to the player who owned the horse at the
  run that completed the rank, whoever owns it now. A player whose account is gone gets
  nothing, and nobody gets it in their place.
- Players read about themed materials in five places. The Leathersmith's "Themed
  tack" section lists the pieces held and what each can make; it takes the
  counts from `GET /crafting/materials` (`themed`). A placing notice names the
  pieces won. The Parade entry screen says what the top three take home
  (`themeMaterial` of the entry options), and Seasonal Events names the month's
  material (`materialName`) while a Parade that gives it takes entries. Both read
  the rule the settlement pays by (`materialOfThemeShow`). The guide explains it.
- First place of a theme show also gets the piece of tack planned for that show
  (Q-DESK-586 A), given by the hourly theme job (`giveThemeShowPrizes`), never by
  the settlement: once per show, after every placing is paid, with one notice
  (`themeShowPrize`). The winner is the player on first place's material row, so
  selling, renaming or losing the horse changes nothing. No show is tied to a
  planned piece until theme shows are switched on (Equoria-4m2ca.10).
- Crafted saddles and bridles carry a discipline list in their recipe and score
  by the tack rules above. A crafted halter counts as a basic halter in
  Conformation Shows (+2). Crafted blankets and saddle pads score nothing and
  are marked "Coming soon". The Handcrafted Bridle, Dyed Leather Bridle,
  Artisan Event Saddle and Legacy Tack Set were deleted by the owner on
  2026-10-23; their saved copies were removed (no refund: the crafting fee was
  burned and the ledger has no pattern for paying a burn back).

## Herbalist

- Server side only (Equoria-t4ekc.1 to .4): the job is still closed and no page calls
  these routes. What a Herbalist makes sells on the Feed Shop's shelf (above) and is
  given to a horse by the rules in `docs/features/feed-system.md`.
- Only a player who holds the Herbalist job and is Premium now may gather or make;
  others are refused with 403. Losing either keeps the plants and the items.
- `POST /herbalist/gather` is free, once per Eastern day, and finds 6 plants
  (Q-DESK-1136 A): six separate draws, five plants equally likely. The chances are
  never shown. A second one that day answers 409 with the plants held.
- `POST /herbalist/make` turns plants and a fee into one inventory record of
  category `herb`, which no horse can wear. The request carries the plants and the
  fee the page showed; any other is refused uncharged. A key that names one press
  works as it does for a craft.

| Item                 | Plants                                 | Fee, EQ |
| -------------------- | -------------------------------------- | ------- |
| Sweet Clover Bundle  | 3 Clover                               | 5       |
| Rosehip Treat        | 2 Rosehip, 1 Honey                     | 5       |
| Raspberry Leaf Blend | 3 Raspberry Leaf                       | 8       |
| Golden Oat Tonic     | 2 Oat Sheaf, 1 Honey, 1 Rosehip        | 12      |
| Mare's Gold Mash     | 2 Raspberry Leaf, 2 Oat Sheaf, 1 Honey | 15      |

- Plants are counts in `User.settings.herbPlants`; the last gather is the Eastern
  day in `herbGatheredOn`. The fee is ledger category `herbMaking`, never
  `crafting`: those rows count pieces made at the workshop.

## Shipped gaps

These are facts about the code today, not promises. Fixing any of them is an
owner decision and a fresh issue.

None known.

## Live implementation map

- Bank and weekly claim: `backend/modules/bank/`
- Coin helpers, system accounts, ledger writes and reads, player-to-player
  transfer: `backend/modules/economy/services/`
- Feed catalog and purchase: `backend/modules/economy/feedShop/`
- Tack catalog, purchase and decoration removal: `backend/modules/economy/tackShop/`
- Inventory equip and unequip: `backend/modules/economy/inventory/`
- Crafted goods on the World shops' shelves: `backend/modules/economy/shopShelf/`
- Vet services: `backend/modules/economy/vet/`; the farrier:
  `backend/modules/economy/farrier/`
- Crafting recipes and craft, and the Herbalist: `backend/modules/crafting/`
- Tack points in a show: `backend/modules/competition/rules/tackScoring.mjs`
- Starter money, starter tack and starter materials:
  `backend/modules/auth/constants/authConstants.mjs`
- Route mounting: `backend/app/routers.mjs`
- Concurrency and ledger tests sit in each module's `__tests__/` directory;
  read them before changing a spend.

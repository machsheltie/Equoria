# Cross-Owner Stud Service Contract

**Status:** Active
**Owner:** Breeding and economy systems
**Last verified:** 2026-12-05
**Load only when:** implementing or reviewing public/private stud listings, cross-owner breeding, stud-fee transfer, stud eligibility, or private breeding requests
**Do not load for:** unrelated economy work, generic horse-detail UI, or broad visual work
**Live sources:** `backend/modules/horses/controllers/horseStudController.mjs`, `backend/modules/horses/services/breedingPairRules.mjs`, `backend/modules/horses/services/studRequestCleanup.mjs`, `backend/modules/breeding/controllers/studBookingController.mjs`, `backend/modules/breeding/controllers/studRequestController.mjs`, `backend/modules/breeding/controllers/studRequestQueueController.mjs`, `backend/modules/breeding/routes/studBookingRoutes.mjs`, `backend/modules/breeding/services/studBookingShared.mjs`, `backend/modules/marketplace/controllers/horseSearchController.mjs`, `backend/modules/economy/services/userMoneyTransfer.mjs`, `packages/database/prisma/`
**Retire when:** superseded by a newer owner-approved contract

This file records the live owner-approved gameplay, money, authorization, and
concurrency invariants for stud listings and cross-owner breeding.

`PRODUCT.md`, `DESIGN.md`, and the active UI rules govern every player-facing
surface. This contract does not prescribe visual layouts or frontend libraries.

## Current boundary

Public stud listings, private stud listings, public cross-owner breeding, and
private breeding request submission/approval/rejection/cancellation are all
implemented and active. Both the own-pair breeding route
(`POST /api/v1/horses/foals`) and the cross-owner stud booking routes share the
single authoritative rule set in `breedingPairRules.mjs`.

Stud listings support two active modes:

- **Public (`At Public Stud`):** a mare owner breeds immediately to a listed
  stallion. One transaction starts the pregnancy and transfers 100% of the
  listed stud fee (zero house cut or burn).
- **Private (`At Private Stud`):** a mare owner submits a request without
  payment. The current stallion owner approves or declines it; money moves only
  on approval.

## Product decisions

1. **Same-breed breeding only (owner ruling 2026-10-20, `Equoria-5nwwf`).**
   Sire and dam must share the same breed, and the foal is always born that
   breed. Horses with no `breedId` or without a usable breed profile are
   refused before any pregnancy or cooldown stamp is written.
2. **Listing state stays on the horse.** `Horse.studStatus` and `Horse.studFee`
   are the single source of truth; the stallion owner sets the fee freely
   (never derived from horse level or stats). Stud listings never expire
   automatically (`Q-3H-1`, 2026-12-04) and remain active until manually
   unlisted or cleared by a horse sale/transfer.
3. **Private requests snapshot the submitted fee.** Approval charges the exact
   fee the mare owner consented to, even if the stallion owner later edits the
   listing fee.
4. **Leaving private mode declines pending requests.** Unlisting, switching
   from Private to Public, or selling/transferring the stallion atomically
   declines all `PENDING` requests for that stallion without moving money.
5. **Approval failures decline; only server faults stay `PENDING` (owner
   rulings `S6`, 2026-10-15, and `S-Q3`, 2026-10-16).** Any eligibility or
   funds failure at approval (`insufficientFunds`, `mareIneligible`,
   `stallionUnavailable`, `mareTransferred`, `ownStallion` — including mare
   cooldown, `Bad` health, or insufficient balance) rolls back the approval,
   transitions the request to `DECLINED`, and notifies both players. Only
   transient server/DB failures (`500`/`503`) leave the request `PENDING`.
6. **Players cannot pay themselves.** Same-owner breeding uses the free
   own-pair flow (`POST /api/v1/horses/foals`, fee `0`); cross-owner stud
   booking rejects a stallion owned by the mare owner.
7. **Zero-fee listings are valid.** Cross-owner breeding at fee `0` proceeds
   without writing zero-value ledger rows.
8. **Both mares and stallions breed and stand at stud only at ages 3–20 game
   years inclusive (owner rulings 2026-10-23 & `Equoria-0norx.2`).**
   `POST /api/v1/horses/:id/stud-listing` refuses stallions under age `3`
   (`stallionTooYoungForStud`) and retired stallions aged `21+`
   (`stallionRetiredFromStud`) for both Public and Private listing writes and
   edits, leaving existing listing state and pending requests untouched. Owners
   may still unlist a preexisting retired stallion (`DELETE`). Marketplace stud
   search (`atStud=true`) excludes stallions outside ages `3–20`.
9. **Both parents must pass the Fair-or-better health gate.** Neither parent
   may be in `Bad` displayed health (`horseHealth.mjs`, owner ruling
   2026-10-23).
10. **Public breeding pays the in-transaction listed fee.** Concurrent listing
    edits and bookings serialize inside Prisma transactions so the player is
    never charged an unconfirmed amount.
11. **No receipts, no odds/genetics previews, no auctions, and no Make Offer
    (owner rulings 2026-10-26 & `Q-3H-3`).** Show the fee directly on the
    action button and act in one click; never expose foal outcome odds,
    genotype previews, auction flows, or public last-sold price history.

## Private-request state machine

`PENDING` is the only mutable `BreedingStatus`. Terminal states never
transition again.

```text
PENDING -> COMPLETED  payment and pregnancy commit exactly once
PENDING -> DECLINED   owner action, permanent invalidity, or listing removed
PENDING -> CANCELLED  mare owner cancels or sells the mare
```

A mare may have at most one `PENDING` private request across all stallions,
enforced by the database partial unique index on `BreedingRecord(damId)` where
`status = 'PENDING'`.

Authorization and payment always use the stallion's **current** owner at
approval. Stored display names (`stallionOwnerName`, `mareOwnerName`,
`sireName`, `damName`) are audit/display snapshots only and are never used for
authorization or payout routing.

## Shared eligibility contract

Own-pair breeding, public stud booking, private submission, and private
approval all use `validateBreedingPair` in `breedingPairRules.mjs`. Submission
is advisory; approval and public booking re-evaluate inside the authoritative
transaction.

The shared rules include:

- different horse IDs, `Stallion` sire, `Mare` dam;
- requester owns the mare (and does not own the stallion on cross-owner flows);
- required public/private listing mode is active;
- same-breed pairing with non-null `breedId` and a valid breed profile;
- both parents aged `3–20` game years inclusive (using `getHorseAgeYears`,
  Eastern game calendar, `7` real days = `1` game year);
- neither parent in `Bad` displayed health (both `Fair` or better);
- mare is not already in foal and is off her `7` **Eastern game calendar day**
  mare-only breeding cooldown (`calendarDateDayIndex` / `00:00` Eastern;
  stallions never have a cooldown or weekly cap);
- requester has enough coins for the applicable fee;
- `POST /api/v1/horses/:id/stud-listing` takes one mark for what the page knew, checked in the
  same guarded write: `?newListing=true` (not at stud), `?feeOnly=true` and `?modeChange=true`
  (at stud). A save writes only what the player changed, so an old page never writes back an old
  fee or mode and never reopens an ended listing (Equoria-aqxv4.6)
- stud listing validation enforces ages `3–20` on `POST /api/v1/horses/:id/stud-listing`
  for both Public and Private modes and edits (refusing `<3` and `21+` while
  leaving listings and `PENDING` requests untouched, while allowing `DELETE`
  to unlist a preexisting retired stallion).

Every failure returns a stable error message (and machine-readable code where
defined). Ownership failures use the repository's standard 404 shape without
leaking private horse or account data.

## Money and transaction invariants

Every money-moving breed or approval runs in one Prisma transaction wrapped in
`withRetryableTxMapping`, preserving the repository deadlock-prevention lock
order (`User` rows ascending `id` -> `Horse` rows ascending `id` ->
`BreedingRecord`):

1. snapshot-read current stallion, mare, owners, and fee and validate via
   `validateBreedingPair` (including breed, `3–20` age window, health, and
   mare cooldown);
2. transfer the exact fee via `transferUserMoneyOrThrow` in
   `userMoneyTransfer.mjs`, locking `User` rows in ascending `id` order and
   writing paired debit/credit `UserTransaction` ledger rows (keeping
   `sum(User.money)` invariant; skipped at fee `0`);
3. pin the still-active sire listing and atomically claim the dam
   (`WHERE id = damId AND userId = mareOwnerId AND inFoalSinceDate IS NULL`),
   locking `Horse` rows in ascending `id` order;
4. create the `COMPLETED` `BreedingRecord` (public booking) or claim the
   `PENDING` `BreedingRecord` into `COMPLETED` (private approval) and write
   in-transaction notification rows;
5. commit payment, pregnancy state, `BreedingRecord`, and notifications
   together, then finalize notification delivery only after commit.

If any step fails, nothing moves. At fee `0`, balance and ledger writes are
skipped.

## Concurrency invariants (covered by real-DB integration tests)

Real-database integration suites under `backend/modules/breeding/__tests__/`
and `backend/modules/horses/__tests__/` verify:

- racing approvals of one request yield one completion and one payment;
- cancel racing approval yields one terminal state, with payment only if
  completed;
- racing private submissions for one mare yield one `PENDING` row;
- public booking racing private approval yields one pregnancy and at most one
  fee;
- unlisting racing approval yields either a paid completion or an unpaid
  decline;
- racing public bookings for one mare yield one pregnancy and one fee.

## Privacy and lifecycle

- Selling or transferring a stallion clears its stud listing and declines
  `PENDING` requests in the same transaction (`horseTransferReconciliation.mjs`).
- Selling or transferring a mare cancels her `PENDING` request in the same
  transaction.
- Account deletion and erasure/anonymization are closed (`Equoria-gfany`,
  `Equoria-81uop`), so no account-anonymization request-cleanup path exists.
- Mutations retain standard authentication, CSRF, validation, rate-limit,
  ownership, and audit middleware.

## Open owner decisions

- policy for legacy horses without a breed record (currently refused at
  breeding time).

# Breeding Specialist Reports Contract

**Status:** Active contract
**Owner:** Project owner
**Last verified:** 2026-12-28
**Load only when:** changing or reviewing the Breeding Specialist's list, price, orders, payment or saved reports
**Do not load for:** breeding or foaling rules, stud bookings, the Vet Clinic's genetics tests, or visual design of the page
**Live sources:** `backend/modules/breeding/routes/breedingSpecialistRoutes.mjs`, `backend/modules/breeding/services/specialistOrder.mjs`, `backend/modules/breeding/services/specialistReports.mjs`, `backend/modules/breeding/services/specialistDesk.mjs`, `backend/modules/breeding/services/pairingReport.mjs`, `backend/modules/horses/rules/pairingReportRules.mjs`, `backend/modules/economy/services/userMoneyTransfer.mjs`, `packages/database/prisma/models/identity.prisma` (`BreedingSpecialist`, `SpecialistReport`), and the tests beside them
**Retire when:** the owner replaces the job, or every rule below is enforced by a named executable test

A Premium player who holds the `breeder` job sets a price. Another player picks
them, a mare and a stallion, and presses one button; the game writes the report
at once. The specialist does nothing (Q-DESK-632, 636).

The server side is live. No page calls it and the job is closed
(`playerJobList.mjs`) until Equoria-omqzc.7, so nobody can be a specialist yet.

## Owner rulings

- **Price:** any whole number of EQ, free included. The specialist keeps all of
  it (Q-DESK-631 A).
- **Pairs:** a mare the player owns; a stallion they own or who is at public or
  private stud; both 3 to 20; one breed (Q-DESK-634 A). Health, a foal on the
  way, rest and a waiting stud request do not refuse, because a report breeds
  nothing.
- **The specialist learns nothing** about who ordered or on which horses, only
  how many reports they have written (Q-DESK-633 B). Their coin row names no
  payer, horse or request, and they get no notice.
- **Who reads:** only the mare's owner of today. The report goes with her when
  she is sold (Q-DESK-637).
- **What it says:** facts any player can already read on the two horses' pages,
  each horse that stands more than once behind their foal, and one plain line
  about the foal (Q-DESK-1042 A). Never odds, genes, traits, numbers for
  inbreeding, or advice.
- **The list** gives a name and a price. No ratings, reviews or blurbs
  (Q-DESK-636).
- **Leaving the job or losing Premium** takes a specialist off the list at once.
  Reports already written stay.

## The specialist's own desk

- `GET` and `PUT /breeding-specialists/mine`: the price, open or closed, and how
  many reports they have written. The count stands nowhere else, and their own
  free orders are in it.
- Only who holds the job now reads or saves it (`holdsJob`). Choosing the job,
  and changing it once in 4 weeks, is the job board's work (Q-DESK-978 A).
- Before the first save the desk is free and closed, and nothing is stored.
  Saving it open puts the specialist on the list.
- Losing Premium or changing job writes nothing: price, switch and count are
  kept, and are back when the job is.

## Orders

- One press is one report and one charge. The page names a press in the
  `Idempotency-Key` header. The same key for the same specialist, mare and
  stallion brings the same report, also after a price change; for anything else
  it is refused.
- The request carries the price the button showed. Another price charges
  nothing and answers with the new one.
- A specialist's order from themselves is free, is saved like any other, and
  works while they are closed to others.
- A block either way refuses, in words that do not say whose block it is. Mutes
  do not count, and blocks do not touch staff.
- Lock order in the one transaction: both `User` rows in ascending id (byte)
  order, the specialist's row, both horses with the lower id first. The job and
  Premium are a plain read. Saving the desk locks the player's `User` row first,
  then the specialist's row.
- Coins move after every check. A refusal throws, so nothing of it stays.

## Saved reports

- `snapshot` has a version and holds horse ids. Only `pairingReportView` of it
  leaves the server, which names every field it sends.
- A horse or a specialist is shown under the name they have today; one that is
  gone keeps the name saved with the report. Everything else stays as on the
  day of the report.

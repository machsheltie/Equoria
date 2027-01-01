# Outage Time-Back Contract

- **Status:** Active contract — implemented 2026-11-18 (Equoria-puj1e.5); the
  newer clocks move too since owner ruling q383 (2026-11-18)
- **Owner:** Project owner (Stacey)
- **Last verified:** 2027-01-01 (an undo writes the age of a horse it retires;
  2026-12-31: a wait gets back only the time it lost to the outage;
  2026-12-28: the spray and grooming product dates move too;
  2026-12-07: a waiting hold, apply or undo keeps no transaction open; each
  career week given back at most once; apply and reverse lock rows in a show
  entry's order)
- **Load only when:** designing, planning, implementing, or reviewing the admin
  "give time back after an outage" operation, the durable nightly-job hold, or
  the overdue-only foaling control
- **Do not load for:** ordinary gameplay timers, player moderation tools, or
  scheduler changes unrelated to outage recovery
- **Live sources:** `packages/database/prisma/models/operations.prisma`,
  `backend/services/cronJobs.mjs`, `backend/services/jobs/`,
  `backend/services/cron-job-service-jobs/`, `backend/server.mjs`,
  `backend/utils/horseAge.mjs`, `backend/modules/admin/`
- **Retire when:** the feature is implemented (change the status to _Active
  contract_ in that change) or the owner withdraws it

**Build order:** fifth of five staff-tool projects (staff foundation, player
conduct, content moderation, identity and ban evasion, then this). It depends
on the staff foundation's admin role, Steward's Office page, and permanent
staff action log; it must not ship before them.

## Purpose

When Equoria is down, players lose time they could not use: horses age toward
retirement at 21, care lapses, cooldowns and deadlines run out. The owner can
give that time back. Owner ruling 2026-10-06: a **true pause** — every game
clock behaves as if the outage never happened. The admin set-age tool stays;
the 8-day world-wide foaling fast-forward does not.

## Invariants

1. Game time froze at the outage start `S` and resumes at the end `E`; the pause
   length is `N = E − S`.
2. Only the Owner can hold the jobs, apply or reverse a time-back (owner ruling
   q377, 2026-11-18; moderators and admins never see the tools). Apply and
   reverse each need one fresh emailed code at that moment (q378); no
   authenticator app.
3. A time-back applies only while nightly jobs are **held** (below).
4. Apply and its record are one transaction: the change set and the
   `staff action` entry cannot disagree. Nothing changes if apply fails.
5. Every field value the operation changes is recorded (table, row, field, old,
   new) so the operation can be reversed exactly once.
6. A window that overlaps an applied, un-reversed time-back is refused (no
   double compensation). `E` may not be in the future; windows over 30 days are
   refused.
7. Every schema `DateTime` field is classified in one rulebook registry,
   `backend/modules/staff/services/timeBackClassification.mjs`, and every field
   it classifies as a past event or a pending deadline has exactly one moving
   rule in `timeBackRules.mjs` (the list apply and preview walk), aimed at that
   field's own table, column and primary key and moved in whole days exactly
   when the column is an `@db.Date`. An unclassified field, a listed field the
   schema no longer has, a field in two lists, or a moved field with no rule,
   two rules or a misaimed rule fails
   `backend/modules/staff/__tests__/staffTimeBackClassificationParity.test.mjs`,
   which reads the composed `prisma/` schema through Prisma's own parser (Equoria-89c8x,
   Equoria-t6d58). A field deliberately left alone goes in `neverMovedFields`
   with its reason. JSON clocks have no registry and no automated check (the
   schema does not say which JSON keys hold a time): the known ones are
   classified in the Rulebook text below (`User.settings.lastWeeklyClaimDate`
   through owed weekly claims; `Horse.tack.glitterSpray.sprayedAt` and
   `Horse.tack.groomingProducts.*.usedAt` moved as past events;
   `User.settings` milestones, crafted
   timestamps and `herbGatheredOn`, `Horse.tack.herb.givenOn` and
   `Horse.tack.pregnancyFeeds`, never moved), and a new one is added there by hand.

## Rulebook

Each row is updated by a database-side expression over its **current** value,
so a player action committing during apply is never overwritten or shifted
twice. Raw SQL must bind instants as UTC explicitly (non-UTC DB sessions shift
raw `Date` binds — Equoria-7uphu).

Apply and reverse lock the rows they change `FOR NO KEY UPDATE` (no moved
column is a key), so a player write that only references a row — a show entry
naming the horse — is not held up by it. They take player accounts first (owed
bank claims, and the owners of horses with a spray or grooming product date),
then Premium memberships and jobs (reverse
takes those after the horses), then horses, shows, then grooms, riders and trainers, then
their assignments: the order a show entry takes its account, its show and its groom, and
letting a groom or trainer go takes them and their assignments, so none of them deadlock
(Equoria-puj1e.5.2, Equoria-n92w8). The accounts are locked in one pass in ascending id order,
the order every payment between two players takes them, and the Owner's own
account (locked for her emailed-code check) takes its place in that pass, so a
payment between her and an owed player cannot deadlock with apply or undo
(Equoria-puj1e.5.4). Apply's pass also takes the mares' owners it will tell that
a stud request was declined. A request sent after that pass, by a player it did
not lock, makes apply roll back and start again; after three starts it is
refused (409 `timeBackStudRequestsChanged`) and nothing changes (Equoria-wa1ze). The horses are
also locked in one pass, lowest id first, before the first rule moves one: apply takes every
horse, undo every horse it recorded a change of (`timeBackHorseLocks.mjs`, Equoria-83sgo). Apply
then moves only the horses it took: one saved after that pass is new since the outage, lost no
time, and keeps its clocks and its age.

| Rule                   | Applies to                                          | New value                                                                                                                               |
| ---------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **1 Past event**       | anchors whose elapsed time drives play              | `t ≤ S → t + N`; `S < t < E → E`; `t ≥ E → t`                                                                                           |
| **2 Pending deadline** | future unlock/close times                           | `t > S → t + (E − max(B, S))`, never less than `t`; `B` is when the wait began; otherwise unchanged (nothing already finished re-locks) |
| **3 Job counter**      | integers a scheduled job advanced inside the window | give back the weeks the job recorded adding to each row in the window                                                                   |
| **4 Never moved**      | security, accounting, records, history displays     | unchanged                                                                                                                               |

`@db.Date` columns (`Horse.dateOfBirth`, `Horse.lastBredDate`,
`Horse.lastVettedDate`) move by the window's length on the Eastern clock rounded
to the nearest whole day (a 23- or 25-hour daylight-saving day is one game day).
Ages are counted in whole Eastern calendar days, so no precision is lost for
play.

A horse gets back only the days it was in the game (owner ruling Q-DESK-1198,
2026-12-28, Equoria-vzc92; `timeBackHorseDays.mjs`). Its arrival is
`Horse.createdAt`, read on the Eastern calendar: in the game when the outage
began, or with no arrival time, its birth date moves by the whole pause; arrived
during the outage, by the days from its arrival day to the day of `E`, never
more than the pause; arrived after the outage, not at all. So a horse that is new
to the game afterwards (from a shop, as a gift, or a new foal) keeps its age,
sex, stud listing and waiting stud requests. A horse bought from another player
was already in the game, so it does get its days.
The rule reads the birth date as it was at that outage, without the days already
given back for later ones (`daysFromLaterOutages`). Days given back before the
Owner last set the horse's age are no longer in the date and do not count: the
set-age tool leaves a `birthDateByOwner` mark on every standing time-back that had
moved that horse's birth date (`recordOwnerAgeChangeTx`), so this never rests on
comparing dates. An age set before the mark existed has none. So
two outages give a horse the same days whichever is given back first, with two
exceptions. Days are counted whole, so a horse born during the older outage (its
first day included) can end one day apart between the two orders, mostly when the
newer outage begins on the date the older one ended. And a horse that turned 21
after the older outage began and before the newer one did gets the newer one's
days only if the older is given back first. The other clocks are still compared
as they stand, so give back the older of two outages first, and undo the last one
applied first.

A wait gets back only the time it lost to the outage (the same ruling, Equoria-p6lzp;
`timeBackWaits.mjs`): the whole pause when it began before `S`, the time from its start to
`E` when it began during the outage, nothing when it began later. When it began:

- `Horse.trainingCooldown`: exactly 7 days before the wait first ended. Time-backs may have
  moved that end since, so the rule walks the horse's recorded changes back to it, passing over
  any an undo put back. (An undo that left more than 50 horses as they were lists only 50 of
  them; all its changes still count.) The three cases of a wait therefore come out the same
  whichever of several outages is given back first.
- `Show.closeDate` and `runDate`: `openDate`, which never moves. No `openDate`: the whole pause.
- `ClubElection` and `HallOfFameRound`: `startsAt`. A vote opened during the outage starts at
  `E`; one still to open now moves whole. `endsAt` moves before `startsAt`, which it reads.
- `ClubPrestigeQuarter.closesAt`: 00:00 Eastern on the day after its `quarter`, for every club of
  the quarter, also one named after the outage but before the time-back.
- `Groom.feeUnpaidSince` and `Rider.feeUnpaidSince` are the exception: a mark made during or after
  the outage still moves by its whole game weeks, as below. The last day to pay rests on it.

`PremiumMembership.endsAt` and `WeeklyTaskSet.claimClosesAt` keep their own conditions: the whole
pause when begun before `S`, otherwise nothing. A wait that was over before a newer outage but not
before an older one still depends on the order: give back the older first.

The weekly-bucketed fields (`Groom.feeUnpaidSince`, `Rider.feeUnpaidSince`)
move by the window's whole game weeks: the most `k` for which `k` Eastern
calendar weeks after `S`, at the same Eastern clock time, is not after `E`. A
value moves `k` calendar weeks and keeps its Eastern clock time, so Sunday
midnight to Sunday midnight across spring-forward is one week though only 167
hours long (Codex r2 #5, 2026-11-19).

The staff pay jobs also settle pay weeks the server missed (Equoria-82zoc). They
pass over the weeks an applied, un-reversed time-back gives back: as many as its
whole game weeks, so none for a pause under 7 days. Those are the weeks it covers
and, when that is one too few, the week it began in as well (`weekGivenBack`,
`timeBackWindows.mjs`). Time-backs that meet count as one. They also pass over any
whole week in which the game was down: no scheduled run on record in it, though
there are earlier ones, and no career week, coin movement or player request
either, because a run is logged only when it can be. A server that starts settles
missed weeks at once, before a time-back can be applied: a week it was down for
only in part is charged. Settled late, a week never costs the player the groom or
rider at once: they have one full pay week after the message to pay (owner ruling
Q-DESK-1156 A, `unpaidStaffWarning.mjs`). The Staff page names the last day to pay, and
a time-back moves that day on. Undoing it puts the unpaid mark back but not the day: a
groom or rider never leaves before a day the page has named, whatever time-backs come after
and also when let go and hired back with the debt. Once everything owed is paid, those days
are done with, and a later unpaid week has its own. A week the undone time-back
had given back is owed again, but costs nobody. The same holds when a later time-back meets
an earlier one and the two, as one, give other weeks back than the first did alone
(`outagesEverGivenBack`, Equoria-mcazm).

### Classification (2026-10-06 code survey)

**Rule 1 — past events:** `Horse.dateOfBirth` (only horses under 21 at `S`; a
horse that turned 21 inside the window goes back below 21; only the days the horse
was in the game, see above), `Horse.lastBredDate`,
`Horse.inFoalSinceDate`, `Horse.lastVettedDate`, `Horse.lastGroomed`,
`Horse.lastShod`, `Horse.lastFedDate`, `TrainingLog.trainedAt` (the
7-day `canTrain` gate — moves together with `Horse.trainingCooldown`),
`GroomAssignment.createdAt` and `startDate` (tenure gates),
`TrainerAssignment.startDate` and, on an ended assignment only, its `updatedAt`
(the day it ended; the trainer care days the Insecure switch-off counts),
`GroomInteraction`
`timestamp` and `createdAt` for interactions inside the trailing care windows
(daily gates, 7/14/30/60-day windows, and DOB-relative developmental windows —
interactions must move with the birth date or a foal's care history shifts
earlier in its life), `StaffMarketplaceState.lastRefresh`, `PlayerJob.pickedAt`
(when a player took a premium job; the wait to change it runs from there),
`Horse.tack.glitterSpray.sprayedAt` and `Horse.tack.groomingProducts.*.usedAt`
(the week a spray or a grooming product lasts).

**Rule 2 — pending deadlines:** `Horse.trainingCooldown`, `Show.closeDate` and
`Show.runDate` (status `open` only), `ClubElection.startsAt` / `endsAt` (status
not `closed`), `Groom.feeUnpaidSince` (bucketed by pay week — a pause under 7 days changes
nothing), `PremiumMembership.endsAt` (only a membership that started before `S`
and that the Owner has not ended), `ClubPrestigeQuarter.closesAt` (the last
moment to make a quarter's Club Prestige pennant; one already past never
reopens). `Show.openDate` is always the creation time, so it is never pending.

**Owner ruling q383 (2026-11-18): the clocks added after the survey get the
time back too, the same as every other game clock.**

- Rule 1: `Horse.hungerSince` (hunger), `Rider.freeAgentSince` (time in the
  riders-for-hire pool), `RiderRetirementSchedule.noticeSentAt` (a rider's
  retirement notice), and the foal's completion receipt, `Horse.traitRevealCompletedAt`.
  Owner ruling q391 (2026-11-20) clears a receipt created inside the outage so
  the nightly pass can reevaluate completion when the foal reaches that age.
  Undo restores the old receipt if it still holds the applied value and has
  not been reissued since.
- Rule 2: `Rider.feeUnpaidSince` (a rider's unpaid pay week; like the groom's,
  moved in whole weeks only), `HallOfFameRound.startsAt` / `endsAt` (voting
  rounds and run-offs not yet decided, `closedAt` null).
- Never moved: `HallOfFameRound.weekStart` and `HallOfFameNomination.weekStart`
  are week names (00:00 Eastern Sunday), not clocks — a round's voting time is
  `startsAt`/`endsAt`, and `weekStart` is the one-round-per-week key, so moving
  it would let a second round open in the same week.
  `RiderRetirementSchedule.assignedAt` is when the hidden age was rolled, a
  record like `GroomRetirementSchedule.assignedAt`. `Rider.hiredAt` (when a
  player hired the rider, Equoria-cs5sh.3) is a record too, like
  `Groom.hiredDate`. So are `Rider.retiredAt` and the rider Hall of Fame's
  `chosenAt` and `keepsakeGrantedAt` (Equoria-75ypl.1).

**Rule 3 — job counters:** `Groom.careerWeeks` (groomCareerProgression, Mon
09:45 UTC), `Rider.careerWeeks` and `Trainer.careerWeeks`
(weeklyRiderTrainerCareerWeeks, Mon 00:15 UTC).
`Horse.age` is recomputed from the shifted birth date in the same transaction.
A horse under 3 again is stored as a Filly or Colt again, and his stud listing
ends as if his owner had withdrawn it: the pending requests are declined and the
mares' owners told (Equoria-wa1ze). The nightly aging pass does the same for any
horse under 3 still stored as listed, so an old listing or request never comes
back to life when he turns 3.
Foal ages follow the shifted birth date on the Eastern calendar. Undo reports
changes recorded by older runs for retired foal fields as skipped.

Career weeks are given back from per-row evidence, never from the run log
(Codex r2 #2/#3, 2026-11-19). Every week a weekly pass adds is recorded in
`staff_career_ticks` (staff kind, staff id, when) in the same SQL statement as
the increment (`backend/utils/staffCareerTicks.mjs`), so a record exists exactly
when the week was added. A time-back takes from each groom, rider or trainer
exactly the weeks recorded for it inside the window: an inactive groom the pass
skipped, a groom whose own increment failed, and the trainers when their half
of the pass failed after the riders' half committed keep their weeks. A retired
staff member keeps its weeks (its retirement stands). The run log is no longer
evidence: it is written after the pass commits, a failed insert is swallowed,
and a rider/trainer pass that fails half-way logs `error`.

Each recorded week is given back at most once (Equoria-puj1e.5.1, 2026-11-20).
Apply marks every week it gives back with a `time_back_changes` row (table
`staff_career_ticks`, the week's id, field `givenBack`); a week marked by a
time-back that has not been undone is never given back again, by an overlapping
window or after an undo and re-apply, and the preview counts only weeks not yet
given back. Undo of a career count adds back exactly the weeks its apply took,
to whatever the count holds now (weeks worked since stay), instead of restoring
the old value only when the count is unchanged; once the time-back is undone its
weeks may be given back by a later, corrected time-back. Example: a groom ages
9 to 10 in the outage, T1 gives it back (9), Monday's pass ages it (10), undoing
T1 gives 11, and a corrected T2 over the outage gives 10: one outage week off,
never two.

The record is complete from the moment its migration ran
(`staff_career_tick_ledger.completeSince`; nothing before it was recorded). A
window that starts earlier cannot prove which staff aged, so apply leaves all
three career counts alone, the preview says so in words ("Can't be given back
for this outage, because the record of which staff aged is incomplete: grooms’
years, riders’ years, trainers’ years."), and the summary lists them as
`unprovableCounters`. The rest of the time-back applies as usual. Residual
risk: a weekly pass run by an older server still up during the deploy that
added the record, after the migration committed, would be unrecorded.

Run logs are kept at least 45 days (`CRON_RUN_LOG_RETENTION_DAYS` cannot go
lower), longer than the longest window, so the preview's list of jobs that ran
during an outage that ended recently is complete.

**Rule 4 — never moved:** login/refresh/verification/reset tokens,
`User.passwordChangedAt`, `User.emailVerifiedAt`, `User.dateOfBirth`,
`GroomSalaryPayment.paymentDate`, competition results, XP/trait/milestone
histories, sales, forum and club records, player blocks and mutes
(`PlayerBlock.createdAt`/`updatedAt`, Equoria-89c8x), `Show.executedAt` and `claimedAt`,
run logs, display-only staff dates, `User.settings` milestones and crafted
timestamps, `User.settings.herbGatheredOn` (the Eastern day of a Herbalist's last
gather, a day's name and not a clock, Equoria-t4ekc.1), `Horse.tack.herb.givenOn`
(the Eastern day a horse last had an herb, likewise a day's name, Equoria-t4ekc.3), MFA recovery codes.

**Feeding days of a mare in foal (Equoria-n7kna):** `Horse.tack.pregnancyFeeds` holds the instant
she was bred and the real Eastern days she was fed on, and never moves. When a time-back (or its
undo) moves `Horse.inFoalSinceDate`, `Horse.pregnancyFeedingsByTier` is counted again from those
days and every recorded move of the pregnancy (`horses/services/pregnancyFeedDays.mjs`):

- A feed moves with the pregnancy. Each feed counts at most once, each day at most once, and only
  the seven days from the breeding day count.
- When two feeds come to lie on one day, the earlier has it. The later takes the next day only if
  its own moved time has reached that day; otherwise it does not count.
- So the count can go down after a time-back, and a day missed before or during the outage can stay
  missed even when she was really fed on every one of her seven new days.
- An undo that puts the pregnancy back counts from the same real days.
- A mare bred before the record was kept has none, and her counts are left alone.

The counts are written in the one update that moves the pregnancy
(`staff/services/pregnancyFeedsPort.mjs`): a second update of a mare would take her owner's account
after the horses.

Her feed clock moves too and can land on a day she was not fed on. A moved clock is not a feed:
`realFeedToday` (`horses/services/pregnancyFeedDays.mjs`) follows a clock that stands on today back
through its recorded moves to the real feed. Three things ask it:

- Breeding: only a real feed of the breeding day is the first of the seven.
- Feeding a mare in foal who has the record: one of her seven days is open to one counted feed, even
  when she is not hungry, unless she was really fed that day or a feed that moved with the
  pregnancy lies on it.
- `Horse.lastFedTier`: the first real feed of the day sets it, for every horse.

The horse page asks the same rule: `GET /horses/:id` answers `feedingDayOpen` to the horse's owner,
and while it is true Feed is on although `lastFedDate` is today (Equoria-xrbw9). The feed on such a
day is an ordinary one: it uses one unit, is worth what any feed is, and is the only one for her foal
that day. The stable page still counts her as fed today, because it reads the moved clock.

What a time-back can still cost:

- A mare in foal whose feeding hours on one of her days fell in the outage: that day can stay missed.
- An undo that puts the pregnancy back: her seven days are the earlier ones again, so a feed after
  them no longer counts, and one of them that had no feed is a missed day.
- A mare who missed a day, often her breeding day: it can stay missed even when her seven new days
  were all fed, with one outage or two.
- For every other horse, and for a mare in foal without the record, the moved clock still decides
  whether one who is not hungry may be fed. That horse can lose the day's feeding and its chance of a
  stat point, but no feed and no hunger level.

**Spray and grooming product dates (Equoria-4d2a9):**
`Horse.tack.glitterSpray.sprayedAt` and `Horse.tack.groomingProducts.*.usedAt` are
past events (rule 1), so a horse keeps the days it had left before a show whose
closing date moved; a week already run out before the outage moves too, and stays
run out. They sit inside one JSON column, so `timeBackTackClocks.mjs` moves and
restores them, not the rulebook: only a value that reads as a time, each recorded
as one change under `horses` (field `tack.…`). An equip writes the whole tack
back under its owner's account lock alone, so apply's account pass also takes
every owner of a horse with either date, and reverse's the present owner of every
horse whose tack it moved. A horse sold while apply or reverse waited for the
accounts, to one it did not lock, keeps its dates as they are; reverse counts it
as skipped.

**Weekly bank claim — owner ruling 2026-10-12: players get a lost week back.**
`User.settings.lastWeeklyClaimDate` is a calendar-week marker, so no shift rule
restores a week that fell entirely inside an outage. Instead, the time-back
grants each player one owed claim for every bank week fully covered by the
window in which they had not already claimed. An owed claim is redeemed through
the normal weekly claim (same amount, ledger-recorded), on top of that week's
own claim; it is recorded per player in the change set so a reversal removes any
owed claim not yet redeemed.

Built 2026-11-18 (`backend/modules/staff/services/timeBackBankClaims.mjs`): a
bank week is Sunday 00:00 to Sunday 00:00 Eastern, fully covered when the window
begins at or before its start and ends at or after its end. A player had already
claimed it when the ledger holds a weekly reward for that week
(`metadata.weekStart`), when their claim marker falls inside it, or when an owed
claim for it is already waiting; accounts created after the week ended are owed
nothing. Owed claims wait in `User.settings.owedWeeklyClaims` as
`{ timeBackId, weekStart }` (server-written only; the players' settings writes
are allow-listed) and each grant is one `time_back_changes` row. One press of
the normal claim pays this week's reward if open plus every owed claim, each its
own ledger row (`metadata.owed: true`); the bank page puts the whole amount on
the button. Undo removes the owed claims still waiting; paid ones stand.

**Time zone — owner ruling (repeated 2026-10-09):** all game timing runs on
Eastern time, never UTC. The window `S`/`E`, calendar-day ages, bank weeks and
job schedules are read in Eastern; the UTC wording in the code survey above
describes the code as surveyed on 2026-10-06 and must be re-checked against the
Eastern migration before planning. Raw SQL must still bind instants with an
explicit zone.

## Fresh-code proof (STAFF-CR-06)

Built 2026-11-18 (`staffFreshCodeService.mjs`, `requireFreshStaffProof`). The
ordinary capability guard alone, which a device trusted for up to 30 days
satisfies, never authorizes apply or reverse:

- A purpose-bound, one-time, short-lived fresh check-in proof, consumed
  atomically by apply and by reverse. It is not interchangeable with the 30-day
  device cookie.
- Invalidated by a password change, a verified-email change, or a role change.
- A `requireFreshStaffProof` route guard in front of apply and reverse.

`scripts/doctrine-checks/check-staff-routes-guarded.mjs` allows the two
capabilities only in the staff routes, and requires `requireFreshStaffProof`
directly after the guard of every `time-back` write except the route that sends
the code. Holding the jobs needs only its capability (q378: a code at apply and
undo, nothing else). A code is purpose-bound (`timeBackApply`, `timeBackUndo`):
a browser check-in code or the other purpose's code never works.

Regressions this project must provide: a trusted 30-day device alone cannot
authorize apply or reverse; a fresh purpose-bound proof works once; replay,
expiry, password change, role change, and use for the wrong purpose all fail.

## Nightly-job hold

The in-memory scheduler stop does not survive a restart, and `server.mjs` starts
every scheduled job at boot in production, plus `showScheduler` every 10
minutes. A hold must therefore be durable:

- A single `GameControl` record (`jobsHeld`, `heldAt`, `heldById`, `reason`)
  is read before every run of **every** scheduled job — Registry A
  (`services/jobs`) and Registry B (`services/cron-job-service-jobs`) both run
  through `CronJobMonitor.runWithHeartbeat`, which reads it. A held job records
  `skipped-held` and does nothing. (`showScheduler` no longer exists: shows
  settle only in the nightly run.)
- The hold is a barrier, not only a flag (Codex r2 #1). Each run reads it after
  taking its own lock, inside that lock's transaction, holding the nightly-job
  barrier lock in shared mode until its body ends. Hold, release and time-back
  apply take the barrier exclusively first, so a hold never commits while a job
  body is mid-run, a job that starts after the hold commits skips, and no job
  runs during apply. A job that starts while the hold, apply or undo is still
  waiting runs normally, and the hold, apply or undo waits for it too (owner
  q398, 2026-11-20; Equoria-puj1e.5.2). If jobs are still running after 10
  seconds, the hold, apply or undo is refused (409 `jobsRunning`) and nothing
  changes. The 10 seconds include any wait for a free database connection:
  with every connection busy it is refused the same way, never a server error
  (Equoria-bhl8m). Undo takes the same barrier first (it does not need the jobs held),
  so no job body runs while it restores (Codex r2, 2026-11-19). While it waits,
  the hold, apply or undo keeps no transaction open: it checks the barrier with
  one quick statement at a time and opens its transaction only once no job is
  running, so the wait takes none of the database connections that jobs
  started meanwhile need for their work (production has 3; Codex
  desk-round-1203b).
- The show settlements that are not nightly jobs take the same barrier in
  shared mode before any row lock (Equoria-puj1e.5.3): the Owner's Run Show and
  test run of a quarantined show. Neither settles a show while apply, undo or a
  hold change holds the barrier, and those wait for a settlement already
  running. They do not read the hold. (The admin's run of every due show,
  `POST /api/v1/shows/execute`, took the barrier too until it was retired:
  owner ruling q158, Equoria-s6cd0. The admin `POST /api/v1/admin/cron/start`
  and `/cron/stop` were retired with it; the hold is the only way to stop the
  nightly jobs.)
- The hand-run clean-up of leaked test accounts
  (`backend/scripts/purge-leaked-test-fixtures.mjs --execute`) takes the barrier
  exclusively as its first lock, without waiting (Equoria-cv50k): an apply, an
  undo, a conformation settlement and a birth each hold a horse while they need
  its owner's account, and the purge holds the account while it waits for the
  horse. Started while a job, settlement or time-back is running, it is refused
  with nothing deleted and can be run again. It is refused the same way when a
  horse it collected no longer belongs to one of the matched accounts.
- The Owner's manual groom payday takes the barrier in shared mode in each
  player's own payment transaction, before its other locks (Equoria-8f5wr): an
  undo takes a player's grooms in more than one pass, so side by side the two
  could deadlock. The payday uses one database connection, and a payment cannot
  outlive its barrier. An apply or undo may run between two players; it never
  runs during a payment. The payday does not read the hold. A player's turn
  waits up to 10 seconds for a free connection and then up to 10 seconds for an
  apply, undo or hold change to end. Past that the payday stops: nothing is
  collected from that player or the ones after, none of their grooms is marked
  unpaid, and the answer is 503 `serviceBusy` with what was collected and how
  many players were not reached. After a payment that failed, marking each
  groom unpaid waits the same way; when it cannot start, the payday stops there
  too and counts that player as not reached, though some of their grooms may be
  marked, and a payment that lost its connection may have been taken all the
  same: the answer says "may not have been collected". A marking that broke off
  does not stop the payday, but the answer is 503 and counts the grooms that may
  still be able to work (`notMarked`): not one that has left, was marked already
  or owes nothing for the week. Running it again in the same pay week puts all
  of it right and charges nobody twice. Once that week has ended (Sunday 00:00
  Eastern) a run is the new week's payday: it also charges players who paid for
  the old week, and takes older weeks recorded as owed in the same payment when
  the player has the coins. The answer says so. A payday that cannot read the staff list answers 503
  too, with every count 0 and `notReached` null (unknown). A request is answered 408
  after 30 seconds like any other; the payday then runs on, and the server log
  has its result.
- Hold and release are admin actions recorded in the staff action log.
- Both registries write `CronRunLog` rows. The admin manual triggers ("deliver
  overdue foals now", the owner's "age every horse now" and the trait-evaluation
  trigger) run through the monitor under their scheduled job's name
  (`foaling`, `dailyHorseAging`, `dailyTraitEvaluation`) and advisory lock: each
  run is in the run log a time-back reads, and each is refused (409) while the
  jobs are held.

## Operation

1. **Hold jobs** (required; the panel offers it).
2. **Enter the window** (`S`, `E` in Eastern time). `N` is the real time that
   elapsed between them. A time the clocks skip (2:00–3:00 a.m. the night they
   spring forward) is refused in plain words, in the panel and by the server
   (`timeBackTimeSkipped`). A time they repeat (1:00–2:00 a.m. the night they
   go back) shows a small choice under that field, and only then: "first 1:xx
   (before clocks went back)" or "second 1:xx (after)". The request carries it
   as `startOccurrence` / `endOccurrence` (`first` | `second`); the server
   refuses a repeated time without it (`timeBackTimeAmbiguous`) and ignores it
   on any other time (Codex r2 #4, 2026-11-19).
3. **Preview** — a dry run with no writes: counts per field, horses that
   un-retire (those that turned 21 during the outage, after its start date and no
   later than its end date by birth date, counted apart from the rest; a birth date
   an age set since put there counts too), how many stud listings end because
   the horse is under 3 again, how many waiting stud requests are declined for
   good, worked examples, and every job run inside the window with its
   irreversible effects.
4. **Give back** — the Owner asks for an emailed code and types it; the
   operation recomputes everything inside the apply transaction. No confirm
   page and no receipt (owner ruling 2026-10-26): the list of time-backs
   changes on the page.
5. **Release jobs.**

**Reverse** adds back the career weeks the time-back took (rule 3) and restores
every other recorded old value only where the field still holds the value the
time-back wrote; values changed by play since then are left alone and
listed — every one the undo did not restore, including a value play set back to
exactly its pre-time-back value (Codex r2 #8). A horse's birth date, age, sex and
stud listing go back together or not at all (`restoreBirthDatesTx`,
Equoria-wa1ze): if the birth date changed since, all four stay as they are; if it
goes back, the sex is the word for the age that results. An age the Owner set since
counts as a change even when it falls on the very date the time-back wrote (the
`birthDateByOwner` mark). The listing comes back
only if he is 3 or older again, still off stud and not sold since, and only if
his owner has neither listed him nor taken him off since: that is the owner's
decision, so listing and unlisting leave a `studListingByOwner` mark on the
time-back and undo leaves a marked stallion's listing alone (Equoria-bo6o4).
Declined requests stay declined. A listing the undo does not bring back stays ended, also
where the horse's stored age was still behind his 3rd birthday when the
time was given back: his owner lists him again. It needs its own fresh emailed
code, is recorded and linked to the original, and runs once.

A horse the undo makes 21 or over again retires as it did at 21: the groom, rider and trainer
assigned to it are released, and it takes no new ones. The undo reads the game day once and judges
every age by it. The recorded age can be years behind the restored birth date when the nightly pass
had stopped, so the undo never stores less than the age that date gave the day before. Every
horse it puts back therefore counts at its true age on that day and the next, also when midnight
passes before the undo is done: one that turns 21 then takes no new staff, and the coming nightly
pass releases those it has. On the 21st birthday itself the stored age may stay 20 until the
nightly pass records the birthday; the horse counts as 21 all the same. A mare in foal keeps her staff until she foals
(owner ruling 2026-10-23; Equoria-2eho9). The undo takes the staff rows of those horses, then
their assignments. Nothing else of theirs changes, as when a horse turns 21.

**Irreversible effects** (named in the preview, never silently undone): shows
already completed and paid, elections already closed, foals already born,
grooms already released for unpaid fees, hoof condition already lowered,
traits already revealed, payroll already charged, stud requests declined because
the stallion is under 3 again.

## Related controls in the same project

- **Deliver overdue foals now** replaces `POST /api/admin/foaling/trigger`'s
  8-day fast-forward: it runs the foaling job at real time, so only mares
  already past their due time foal. The fast-forward is removed.
- **Horse lookup** by id or name shows owner, birth date, age, retired or not,
  pregnancy and due time, and the foal's age in days. Built 2026-11-18:
  `GET /api/v1/staff/horses/lookup?q=` behind `horse.admin` (the Owner and
  Admins; moderators are refused), at most 20 horses, ages read from the birth
  date on the Eastern calendar. It also shows the horse's traits by their
  authored names; hidden traits are named for the Owner alone
  (`traits.hidden.view`), everyone else sees how many are hidden.

## Fields not yet ruled on

A `DateTime` field added later that drives play goes in `unruledFields` in
`backend/modules/staff/services/timeBackClassification.mjs` until the owner
rules; it is not moved, and the preview names it as left alone. The list is
empty since owner ruling q383 (2026-11-18).

## Tests the implementation must provide

Real database and real admin HTTP path (role, CSRF, MFA); no mocks.

- Every rule with fields before, during, and after the window; day rounding;
  un-retirement at 21; passed deadlines stay passed; both training gates move.
- Horses that came into the game during or after the outage get only the days
  they were there, read on the Eastern calendar across both clock changes
  (`staffTimeBackHorsesThatCameLater.integration.test.mjs`).
- Preview writes nothing.
- Apply refuses without a hold, without MFA, for a non-admin, for an overlapping
  window, a future end, and a window over 30 days.
- A player action during apply is neither overwritten nor double-shifted.
- A show entry during apply over the same horse, show or account finishes and
  so does the apply (`staffTimeBackShowEntryLocks.integration.test.mjs`).
- Reverse restores, skips values changed by play, and cannot run twice; it
  waits for a running job body.
- Career weeks come back only where a pass recorded adding them: not for an
  inactive groom, a failed increment, or trainers after a half-failed pass; a
  pass with no run-log row still counts; a window before the record leaves the
  counts alone and names them; a week is never given back twice — not after an
  undo, a later pass and a re-apply over an overlapping window, nor by two
  overlapping give-backs (`staffTimeBackCareerWeeks.integration.test.mjs`).
- A held job skips after a simulated restart, including `showScheduler` and
  Registry B jobs.
- Overdue foaling foals only past-due mares; the fast-forward endpoint is gone.
- The classification sentinel fails on a planted unclassified `DateTime` field,
  and on a moved field whose rule is missing, aimed at the wrong table, column
  or key, or moves an `@db.Date` column as an instant (Equoria-t6d58).

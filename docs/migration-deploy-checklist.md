# Migration and Deployment Safety

**Status:** Active runbook
**Owner:** Database and deployment configuration
**Last reviewed:** 2026-12-26
**Load only when:** planning or reviewing a dependency-major, Prisma/schema, data, or authentication/authorization migration, or backing up or restoring the live database
**Do not load for:** ordinary package use, patch/minor updates, routine Prisma queries, or unrelated implementation
**Live sources:** manifests/lockfiles, Prisma schema and migration history, `.railway/railway.ts`, affected readers/writers/tests, target platform configuration, and current official vendor guidance

## Trigger

Use the general migration rules for every dependency-major, schema, or data
change. Apply the authentication-sensitive section as well when a Prisma
migration purges, rehashes, changes identity/ownership semantics, or
restructures rows used to authenticate or authorize players—for example
`User`, refresh/verification tokens, sessions, MFA data, or a future
access-control table. If impact is uncertain, treat the sensitive section as
triggered until source and migration SQL prove otherwise.

This checklist does not authorize running a migration or changing production data.

## General migration rules

Plan one target at a time. A newer dependency version or generated migration
does not authorize its own adoption or execution.

For a dependency-major change:

- record the exact installed and proposed versions from current manifests and
  lockfiles;
- use the vendor's current official release notes and migration guide;
- establish a clean relevant baseline before changing dependencies;
- identify runtime, peer, type, plugin, config, and deployment compatibility;
- separate required migration work from unrelated refactoring;
- define focused checks, full regression gates, rollout, and rollback;
- retire any task-specific plan after completion.

Before creating or applying Prisma/SQL:

- confirm the change and target environment are explicitly authorized;
- inspect schema, migration history, deployment ordering, and every affected
  reader/writer;
- review generated SQL; generated output is never self-approving;
- define old/new compatibility, backfill/cutover/cleanup phases, locking and
  data-volume risk, and rollback or forward repair;
- replay migrations against a fresh disposable database and test the affected
  behavior;
- never use destructive reset or data-loss commands against shared or
  production data.

Production execution requires current backup/recovery, ordering, observation,
success, abort, and failure-handling criteria. A development migration file is
not a production runbook.

## Two deploys for anything the server reads

Railway runs `prisma migrate deploy` inside the new deployment's start command
while the old deployment is still serving; the old one stops only after the new
one passes `/health`. On 2026-12-08 that overlap was about 19 seconds
(Equoria-2yb2b.2: migration applied 15:31:06Z, old container stopped 15:31:25Z).
Any migration the old code cannot run against fails its requests for that long.

- Removing or reshaping something the server reads is two deploys
  (expand/contract). Deploy 1 stops every read and write of the column or table
  and is pushed to `master` on its own. Deploy 2 is the migration alone.
- This covers `DROP COLUMN`, `DROP TABLE`, `RENAME COLUMN`, a table
  `RENAME TO`, and `ALTER COLUMN ... TYPE`, also inside a `DO` block or an
  `EXECUTE` string (`'...'`, `E'...'` or `$tag$...$tag$`), and with the `COLUMN`
  keyword left out. The check reads only a literal right after `EXECUTE` or
  `EXECUTE format(`; SQL built by concatenation, held in a variable, or passed as
  a `format()` argument other than the first is not seen, so review such a
  migration by hand. `DROP INDEX` and
  `DROP CONSTRAINT` are not detected; dropping a unique index an upsert or
  `ON CONFLICT` relies on is the same hazard, so treat it the same. On the
  push-to-master Doctrine Gate `origin/master` is the pushed head, so only the
  pre-push run and pull requests enforce the order. A rename is add-copy-switch-drop
  over the same two steps, never one statement.
- The deploy-2 migration's leading comment block carries
  `-- readersRemovedIn: <sha>`, the pushed deploy-1 commit.
  `scripts/doctrine-checks/check-destructive-migration-two-deploys.mjs` fails a
  new destructive migration without it, or whose commit is not yet on
  `origin/master`, or is not before the commit that adds the migration. The
  migrations in `destructive-migration-baseline.json` predate the rule; never
  add a name there.
- Additive changes (a new nullable column, a new table, a new index) need no
  second deploy: old code ignores them.
- The check proves commit order, not that the named commit removed every
  reader. Search backend, scripts and raw SQL for the name before writing the
  marker. Other breaking changes (a new `NOT NULL` or `CHECK` the old code
  violates, a removed enum value) still need the Preflight compatibility review
  below.
- Once a column is gone, do not add it back to undo a missed overlap; that is
  two more risky deploys. Record the evidence in the issue instead.

## Authentication-sensitive rationale

A historical refresh-token hashing migration invalidated stored token rows while older workers could still serve refresh requests. Missing tokens were temporarily liable to look like reuse. The runtime now distinguishes the zero-token upgrade cohort with `sessionUpgradeRequired`; deployment sequencing must still prevent stale workers and new schema/data semantics from overlapping unsafely.

The shared auth limiter currently allows **200 failed** attempts per 15-minute window and skips successful requests. Do not change that control to compensate for a migration. Source, security doctrine, and the drift sentinel own the value.

## Preflight

- [ ] Resolve the exact database/environment and confirm it is the intended target.
- [ ] Read the migration SQL, affected Prisma models, every runtime reader/writer, and rollback/forward-repair constraints.
- [ ] Measure the expected affected-row cohort using a read-only query approved for the target environment.
- [ ] State expected player impact, including forced reauthentication, temporary unavailability, and any irreversible transformation.
- [ ] Confirm old application code can coexist with the new schema/data. If not, design an explicit drain/maintenance/compatibility phase supported by the actual platform; do not invent a feature flag or endpoint that does not exist.
- [ ] Confirm missing-row behavior fails safely and does not misclassify expected migration fallout as token theft/reuse.
- [ ] Add or identify current tests for the transformation and the old/new runtime boundary.
- [ ] Establish backup/restore or forward-repair capability appropriate to the migration before mutation begins.
- [ ] Define exact success, abort, and observation thresholds.

## Deployment

1. Stop incompatible old/new code overlap using the deployment mechanism actually available for the target platform.
2. Run `prisma migrate deploy` through the configured fail-fast path. Do not swallow, background, or continue after a migration failure.
3. Verify migration status and the expected row-count/data invariants before accepting application health.
4. Start or release compatible application instances only after the migration success criteria hold.
5. Keep the operation observable until authentication traffic and error rates stabilize.

Railway's current start sequence lives in `.railway/railway.ts` and reaches Railway only through `railway config apply`. Read it immediately before planning; this document does not duplicate its shell command or URL-selection details.

## Postflight

- [ ] Verify login, refresh, logout, verification, MFA, and affected authorization paths as applicable.
- [ ] Compare expected and actual transformed/purged row counts.
- [ ] Monitor server and audit logs for `sessionUpgradeRequired`, token-reuse signals, authentication failures, rate-limit saturation, and unexpected authorization failures.
- [ ] Confirm no stale application instances remain.
- [ ] Record actual impact and any forward repair in the migration/issue evidence, not as a permanent status claim in this runbook.

Pause further mutation and escalate if expected counts diverge, migration status is ambiguous, stale code is still serving, or security signals cannot be distinguished from planned cohort behavior.

## Backup and restore of the live database

For the genetics switch-over only: a one-time copy, not a schedule. This section
goes when `backend/scripts/snapshot-horse-appearance.mjs` goes. That script's
header holds its full rules; this is the order to use it in.

There are two files, and they do different jobs:

- **The snapshot** holds every horse's coat, genes, picture and parents. It is
  the way back for a damaged coat, one named horse at a time.
- **The dump** holds the whole database. It is for reading old values and for
  the rehearsal copy. **It is never restored over the live game**: that would
  lose everything players did since, and it stops working once a later migration
  has landed.

### Which database am I on

Use two **Git Bash** windows (not PowerShell: the commands differ) and never change
what one points at. In each, first:
`export PATH="/c/Program Files/PostgreSQL/18/bin:$PATH"`.

| Window        | `DATABASE_URL` and the `PG` variables | Steps done in it                                                                                    |
| ------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **LIVE**      | the live database                     | Take the backup, the switch itself, Run the scripts (second), Check after the scripts ran, Way back |
| **REHEARSAL** | the laptop, `equoria_rehearsal`       | Prove it on a copy, Run the game on the copy, Run the scripts (first)                               |

Put the connection in the shell, never in a command or a file:
`read -rs DATABASE_URL && export DATABASE_URL`, then paste; the same for
`PGPASSWORD`. Set `PGHOST`, `PGPORT`, `PGUSER` and `PGDATABASE` too. Without
`DATABASE_URL` the scripts read `backend/.env`, which is the laptop.

**At the start of every heading below, and in any new window, check both:**

1. `psql -c "SELECT current_database(), (SELECT count(*) FROM horses) AS horses;"`
   gives the name and horse count you expect.
2. The line every accepted run of the snapshot script prints near the top,
   `Database "<name>" on host <host>:<port>.`, names the same database, and the host
   and port are the ones you set for this window. Through a tunnel the live database
   also shows as `localhost`: then the port and the name tell the two apart.

If either is wrong, close the window and open a new one. Write the live database
name and horse count on the bead before you start; never the address.

### Before you start

- Use the PostgreSQL client in `C:/Program Files/PostgreSQL/18/bin/`. Run
  `SHOW server_version;` on the live database first and stop if the server is
  newer than `pg_dump --version`.
- Save both files in `Equoria Folders/db-backups/` on the laptop's Desktop. The
  dump holds player emails: never commit, upload or paste it. Check the folder is
  in no repository: `git -C <folder> rev-parse --show-toplevel` must answer
  `not a git repository`. The snapshot script refuses any other kind of place,
  ignored by git or not; `pg_dump` does not, so check before the dump.
- No deploy running, no other landing, and between 10 am and 8 pm Eastern, clear
  of the nightly and Monday jobs. Nobody starts foaling by hand.

### Take the backup

**Only before the first switch script runs with `--apply`.** From then on the
before-switch snapshot on the bead is the only good one, whatever stops or is
started over. A snapshot taken later holds any damage already done, and a check
against it gives an all-clear on wrong coats. Write "first `--apply`" with the date
and time on the bead when it happens; if you cannot tell whether one has run, treat
it as run. (The extra snapshot in "Run the scripts" is a third file with its own name.
It never takes the place of this one.) To take the backup again before that, first run
the compare of "Check after the scripts ran" against the snapshot already on the bead:
it must pass. Then mark the old names on the bead as replaced.

LIVE window, from the repository folder. The names hold the time, so a new file never
replaces an older one:

```bash
folder="C:/<path to>/db-backups"
stamp=$(date +%Y-%m-%d-%H%M%S)
before="$folder/$stamp-before-switch-horses.jsonl"
dump="$folder/$stamp-before-switch.dump"
```

The snapshot comes **first**: a horse born between the two is then only listed as
born since, not reported missing.

```bash
node backend/scripts/snapshot-horse-appearance.mjs --snapshot="$before"
[ ! -e "$dump" ] && pg_dump --format=custom --no-owner --no-privileges --file="$dump" || echo "NO GOOD DUMP: stop"
```

`pg_dump` replaces an existing file without asking; the test in front of it stops
that. The snapshot's `database` must be the live name and its `horses` the live count;
otherwise stop. **Write both full file names on the bead now**, with the snapshot's
`database`, `snapshotTakenAt` and `horses`, as "before-switch". In any other window,
set `folder`, `before` and `dump` again from the bead, never from a guess or the newest
file in the folder.

Record these counts beside them, never the contents:

```sql
SELECT (SELECT count(*) FROM horses) AS horses,
       (SELECT count(*) FROM "User") AS users,
       (SELECT count(*) FROM breeds) AS breeds,
       (SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL) AS migrations;
```

### Prove it on a copy

REHEARSAL window. `pg_restore --list` reads only the table of contents, so it
passes on a cut-off file. Only a restore proves the dump. The copy does not exist
yet, so check this window first: only the laptop has `equoria_test`, so this must
answer 1.

```bash
psql -d postgres -c "SELECT count(*) FROM pg_database WHERE datname = 'equoria_test';"
```

Then, with no test or build going, make the copy and do the two checks. Stop if
either command prints an error: an `equoria_rehearsal` left from an earlier try would
be read in its place. Drop it first (`dropdb equoria_rehearsal`, in this window only).

```bash
createdb equoria_rehearsal
pg_restore --no-owner --no-privileges --exit-on-error --dbname=equoria_rehearsal "$dump"
```

Never restore over `equoria` (the laptop's game) or `equoria_test`. Then:

1. Run the counts query again: `breeds` and `migrations` match, `horses` and
   `users` are the same or higher only by what arrived while the backup ran.
2. This exits with 0:

   ```bash
   node backend/scripts/snapshot-horse-appearance.mjs --compare="$before" --hidden --rehearsal-copy
   ```

Go on with the switch only after both. A rehearsal on an older copy does not prove
the file of the day. `--rehearsal-copy` belongs in this window only: a result with
it says nothing about the live game.

### Run the game on the copy

In the REHEARSAL window, with a free `PORT`, start `node backend/server.mjs`. Never
set `NODE_ENV=production` there: that starts the nightly jobs. Set no `GMAIL_*` or
`SMTP_*`, so no mail is sent. **Never use `railway run`**: it passes in the live
database and mail settings. The server fills the rider pool of the copy when it
starts, which is harmless.

### Run the scripts

First in the REHEARSAL window on the copy, then in the LIVE window. When they may run
for real on the live game:

| When                                | What                                                                                                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Before the switch-over**          | All of them, for every horse, in the order below.                                                                                                                |
| **Once, straight after the deploy** | The same scripts in the same order, for the horses born during it. The shade script **only with `--ids`**. The curl script for the whole herd, then never again. |
| **Later**                           | Only the shade script, only with `--ids`, for a foal that was born by today's rules (its birth logged that it fell back to the old inheritance).                 |

Nothing else. Any other run after the switch-over could change a coat a player has
already seen.

1. Note the highest horse number on the bead: `SELECT max(id) FROM horses;`.
2. Count the seed's characters in the vault, without showing it:
   `tr -d '\r\n' < "<vault file>" | wc -c` must show exactly 64. Any other count means the
   file is cut short or damaged: **stop, run no script**, and do not lengthen the seed or
   make a new one, because horses may already have looks drawn from the whole one. Find the
   whole seed first (an older copy of the vault), or ask Stacey.
   Then set it, also without showing it: type `read -rs seed`, press Enter, paste it from
   the vault, press Enter. `echo ${#seed}` must show exactly 64 too; if not, set it again
   before running anything.
   Never type it in a command. Use `"$seed"` in the commands, and `unset seed` when the
   last script is done.
3. Run the scripts in the order of the table under "Hidden records after a way back",
   which also shows the command. Each one three times: a dry run, a real run, and a
   second real run, which must write 0. If the tendency, pigment, marking or hair
   script still writes foals the second time, run it again until it writes 0: such a
   foal has a lower number than a parent.

   **The dry runs of those four can count too low.** A foal waiting for its parents is
   reported as still waiting, though the real run fills the parents first and then
   finishes it. That is not a fault, and no wrong value is stored. Judge by the real
   run: after the last one, no foal may still be waiting.

4. **Just before the first real run of the shade script, in each row of the table above,
   take one more snapshot,** and write its name on the bead as "before-shades". Every
   such file keeps its own name and time on the bead; the way back for a run is the one
   taken just before that run. On the copy, put `rehearsal` in the name:

   ```bash
   shades="$folder/$(date +%Y-%m-%d-%H%M%S)-before-shades-horses.jsonl"
   node backend/scripts/snapshot-horse-appearance.mjs --snapshot="$shades"
   ```

   Then keep what the shade script prints, in the same folder. `writtenIds` in it names
   every horse it changed. Add `--ids=12,15` to correct only those horses:

   ```bash
   node backend/scripts/align-appearance-shades.mjs --seed="$seed" --apply --confirm-database=<name> | tee "$shades.$(date +%H%M%S).txt"
   echo "${PIPESTATUS[0]}"
   ```

   That number is the script's own exit code. A list it cannot read is refused, never
   read as "all". With `--ids`, `scanned` must be how many horses you named.

5. A horse in `changedDuringRunIds` was skipped: run that script again at once with the
   same seed, and for the shade script the same `--ids`. The genome, tendency, pigment, marking and hair scripts give only a count,
   `changedDuringRun`, and still exit with 0: when it is not 0, run that script again
   until `written`, `changedDuringRun` and `failed` are all 0. For the other lists see "Hidden
   records after a way back".

**Straight after the deploy,** this finds the horses born by the old rules since step 1.
Their numbers are the `--ids` for the shade script, after a new before-shades snapshot:

```sql
SELECT id FROM horses
WHERE id > <the number from step 1>
  AND "appearanceGenome"->>'status' IS DISTINCT FROM 'genomeNative'
ORDER BY id;
```

**No numbers: skip the shade script in this round.** It refuses an empty `--ids=`. Never
leave `--ids` out instead: that runs every horse.

In that round the dry run of the genome script must say `stale` 0 and `unreadable` 0. If
either is not 0, stop: a rebuilt record loses its curl genes.

**For a later foal,** the log line of its birth says "fell back to old inheritance" and
names only its sire and dam. This finds the foal. Take only one whose `createdAt` (UTC) is
the time the line was logged, and use its number as the `--ids`. If none is, or the line
says `unknown` for a parent, run nothing and record the line on the bead:

```sql
SELECT id, name, "createdAt" FROM horses
WHERE "sireId" = <sire> AND "damId" = <dam>
  AND "appearanceGenome"->>'status' IS DISTINCT FROM 'genomeNative'
ORDER BY id DESC;
```

A line that begins "A new horse" is not a foal: run nothing for it.

### Check after the scripts ran

Back to the **LIVE** window. Do the two checks of "Which database am I on" again.

```bash
node backend/scripts/snapshot-horse-appearance.mjs --compare="$before" [--allow-ids=1,2]
```

It passes only when all of these hold:

- it exits with 0 (`echo $?` straight after it);
- its `Database` line names the live host, and `database` and `snapshotDatabase` are
  both the live name;
- `snapshotFile` and `snapshotTakenAt` are those of the **before-switch** file on the
  bead, and that time is earlier than the first `--apply` written there.

It refuses to run on the rehearsal copy. Never add `--rehearsal-copy` to get past
that: it means you are in the wrong window.

`--allow-ids` is for horses whose shown color was corrected on purpose; it excuses
the coat and the picture, never a gene or a parent. The hidden records are left out
because the scripts fill them. `starterChosenSinceIds` and `bornSinceIds` are normal
play (look at each listed starter: its color must fit the breed its player chose), and a horse that had a birthday is not reported. Anything in `different` or
`missingIds` stops the switch.

### Way back for damaged coats

Only when stored coats are wrong. A problem in the release itself is undone by
reverting its commit, not here.

LIVE window, after the two checks of "Which database am I on". There are now three
snapshots, and only one is the way back for a coat:

- `$before`, **from before the switch**: the good coats. Every step below uses it.
- `$damaged`, taken in step 1: the coats as they are now, wrong ones included. It is
  only for undoing this restore. **Restoring from it by mistake puts the wrong coats
  back,** and a compare with it then passes. Every command below must show the
  before-switch file as `snapshotFile`.
- `$shades`, from just before the shade script: only for hidden records, see "A wrong
  hidden shade".

1. Take the snapshot of the damage, and write its name on the bead as "damaged":

   ```bash
   damaged="$folder/$(date +%Y-%m-%d-%H%M%S)-damaged-horses.jsonl"
   node backend/scripts/snapshot-horse-appearance.mjs --snapshot="$damaged"
   ```

2. List what is wrong, **without `--allow-ids`**, so the horses excused before are
   listed too:

   ```bash
   node backend/scripts/snapshot-horse-appearance.mjs --compare="$before"
   ```

   Sort every id in `different` into one of two lists on the bead: **put back**, or
   **keep** (its shown color was corrected on purpose and the correction is right).
   A horse with a wrong correction goes under "put back".

3. Dry run for the "put back" list. `snapshotFile` must be the before-switch file,
   and `snapshotTakenAt` and `snapshotHorses` must match the bead:

   ```bash
   node backend/scripts/snapshot-horse-appearance.mjs --restore="$before" --ids=1,2
   ```

   "Nothing to put back" and exit 1 mean the wrong file or the wrong ids, not that
   the work is done. If any horse is listed in `blocked`, nothing will be written:
   look at that horse before leaving its id out. `starterChosenSince` means its
   player picked a breed, and it keeps its new coat. `notTheSameHorse` means its
   breed, sex or a parent is different, which normal play never does.

4. The same command for real, with the **live** database name:

   ```bash
   node backend/scripts/snapshot-horse-appearance.mjs --restore="$before" --ids=1,2 --apply --confirm-database=<live name>
   ```

   It writes back the visible coat (`phenotype`, `colorGenotype` and `imageUrl`) and
   nothing else, **not the hidden record**, so a sale, a new name or a foal since then
   stays. A horse in `changedDuringRunIds` was skipped: look at it, then run again.

   One run may take 120 seconds. Over that it fails with an error code, exits with 1
   and has written **nothing**. Restore in smaller groups then, for example 100 ids
   at a time.

5. **The way back ends here, and only when this exits with 0** and `snapshotFile` is the
   before-switch file, never the damaged one. Read it as under "Check after the
   scripts ran":

   ```bash
   node backend/scripts/snapshot-horse-appearance.mjs --compare="$before" [--allow-ids=<the keep list>]
   ```

   Until then the live game is still wrong. Go back to step 2 with what it lists. A
   horse that a restore blocks as `notTheSameHorse` keeps failing here: stop, record
   it on the bead and get help. Never leave it out to get a clean result.

6. Hidden records, next heading.
7. Foals in `foalsBornSinceIds` keep the coat they were born with. Record them.
8. If a migration renamed colors or pictures since the snapshot, check the restored
   horses' names and pictures by hand.

To rehearse this on the copy, take a snapshot of the copy itself, under a name with
`rehearsal` in it, and use that instead of `$before`.

### Hidden records after a way back

A restore does not touch the hidden records. A record filled in **before** the
damage was fitted to the right coat and is fine again. One filled in **while the
coat was wrong** was fitted to the wrong coat, and most of these scripts will not
replace it. In this order, each in `backend/scripts/`, dry run first:

| Script                           | A finished record                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backfill-appearance-genome`     | **Replaced** when the horse's genes are no longer the ones it was made from (`toWrite.stale`). The rebuilt record has no curl genes until the last script has run again. |
| `backfill-appearance-tendencies` | Left alone. Fills only an empty record, or a foal's that waited for its parents.                                                                                         |
| `backfill-appearance-pigment`    | Left alone. Adds only a missing pigment block.                                                                                                                           |
| `backfill-appearance-markings`   | Left alone. Adds only missing white and marking blocks.                                                                                                                  |
| `backfill-appearance-hair`       | Left alone. Adds only a missing hair block, which does not depend on the coat; needs the **same** `--seed` as before. It never prints it.                                |
| `align-appearance-shades`        | **Corrected** where the hidden shade, black spread, sooty, pangare or flaxen is not the one the coat shows. Everything else, white markings included, is left alone.     |
| `draw-existing-horse-curls`      | Left alone. Draws curl genes where there are none; needs the **same** `--seed` as before.                                                                                |

- Run each like this, first without the last two options (a dry run). Leave
  `--seed` out for the genome script only: it draws nothing.

  ```bash
  node backend/scripts/align-appearance-shades.mjs --seed="$seed" --apply --confirm-database=<live name>
  ```

  For the shade script, first do step 4 of "Run the scripts": a new before-shades
  snapshot, and the `tee` form of this command, which keeps `writtenIds` (once the new
  release is live, with `--ids`, as the last point below says). Those two are the only way
  back for a wrong hidden shade.

- **The seed is secret and the same for every script and every run on one
  database.** This code is public, so a draw made from the horse's number alone
  could be worked out by anyone. The seed is kept in the vault: never on a bead, in
  a log or in this file. A script that draws stops without it, or when it has fewer than
  32 characters. If the vault has none yet for this database, make one of 64 characters
  straight into a new vault file, without showing it (this refuses a file that exists):
  `(set -C; openssl rand -hex 32 > "<vault file>")`. Count it at once, as step 2 of "Run the
  scripts" says: only a file of exactly 64 may be used.
  Never replace or lengthen one that a script has already written with.
- The shade script exits with 1 when it lists a horse. `missingIds`,
  `quarantinedIds` and `unreadableIds` have no usable hidden record;
  `unreachableIds` could not be fitted to their coat; `pedigreeLoopIds` are
  recorded as their own ancestors. Settle them before the new release goes out.
  **For a loop: settle the wrong parent, then run the script again.** Until then the
  looped horse also keeps a wrong hidden shade or black spread.
- A restored horse whose **white markings** were filled in from the wrong coat stays
  wrong in its hidden record, and no script here repairs that. Record those ids on
  the bead. The new release reads these records, so it does not go out until they
  are settled.
- Once the new release is live, run these for real only as the first table of "Run the
  scripts" allows: once straight after the deploy for the horses born during it, and
  later only the shade script with `--ids` for a foal born by today's rules. Anything
  else could change a coat a player has already seen. For any other horse do the dry
  runs, and if one has anything to write, stop and record it on the bead.

### A wrong hidden shade

`--restore` does **not** put a hidden record back, and running the shade script again
does not either: it finds nothing wrong. The only way back is the before-shades snapshot
together with `writtenIds`:

- The horses to look at are those in `writtenIds`, and those in `failedIds`: a write
  that lost its connection may still have been stored. If the printed list is lost,
  `--compare="$shades" --hidden` straight after the run names the same horses.
- The old record of each is its `appearanceTendencies` in the before-shades file.
- No script writes it back. Stop, put the horse numbers on the bead and get help. Never
  put a record back on a horse that is not in one of the two lists.

### Clean up

`dropdb equoria_rehearsal` when the rehearsal is over. Delete the dump and the
snapshots after seven clean days on the new release.

## Out of scope

- General database engine/storage migrations
- JWT signing-secret rotation
- Permission to raise rate limits, disable controls, mutate production, or perform rollback

Use `docs/SECURITY_TESTING.md`, current schema/migrations, official vendor
guidance, and platform configuration for those concerns.

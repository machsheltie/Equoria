# Migration and Deployment Safety

**Status:** Active runbook
**Owner:** Database and deployment configuration
**Last reviewed:** 2026-12-24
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

### Before you start

- Use the PostgreSQL client in `C:/Program Files/PostgreSQL/18/bin/`. Run
  `SHOW server_version;` on the live database first and stop if the server is
  newer than `pg_dump --version`.
- Save both files in `Equoria Folders/db-backups/` on the laptop's Desktop. The
  dump holds player emails: never commit, upload or paste it. Check the folder is
  in no repository: `git -C <folder> rev-parse --show-toplevel` must answer
  `not a git repository`. The snapshot script refuses any other kind of place,
  ignored by git or not; `pg_dump` does not, so check before the dump.
- Put the connection in the shell, never in a command or a file: `PGHOST`,
  `PGPORT`, `PGUSER` and `PGPASSWORD` for the PostgreSQL tools, `DATABASE_URL`
  for the script. Without `DATABASE_URL` the script reads `backend/.env`. Every
  run prints the database name it used: read it.
- No deploy running, no other landing, and between 10 am and 8 pm Eastern, clear
  of the nightly and Monday jobs. Nobody starts foaling by hand.

### Take the backup

The snapshot comes **first**: a horse born between the two is then only listed as
born since, not reported missing.

```bash
node backend/scripts/snapshot-horse-appearance.mjs --snapshot=<folder>/<date>-horses.jsonl
pg_dump --format=custom --no-owner --no-privileges --file=<folder>/<date>.dump <database>
```

Record these counts with the file names on the bead, never the contents:

```sql
SELECT (SELECT count(*) FROM horses) AS horses,
       (SELECT count(*) FROM "User") AS users,
       (SELECT count(*) FROM breeds) AS breeds,
       (SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL) AS migrations;
```

### Prove it on a copy

`pg_restore --list` reads only the table of contents, so it passes on a cut-off
file. Only a restore proves the dump. Point the `PG` variables at the laptop's own
server, and run this with no test or build going:

```bash
createdb equoria_rehearsal
pg_restore --no-owner --no-privileges --exit-on-error --dbname=equoria_rehearsal <folder>/<date>.dump
```

Never restore over `equoria` (the laptop's game) or `equoria_test`. Then, with
`DATABASE_URL` naming the copy:

1. Run the counts query again: `breeds` and `migrations` match, `horses` and
   `users` are the same or higher only by what arrived while the backup ran.
2. `node backend/scripts/snapshot-horse-appearance.mjs --compare=<snapshot> --hidden`
   exits with 0.

Go on with the switch only after both. A rehearsal on an older copy does not prove
the file of the day.

### Run the game on the copy

In a shell with `DATABASE_URL` naming the copy and a free `PORT`, start
`node backend/server.mjs`. Never set `NODE_ENV=production` there: that starts the
nightly jobs. Set no `GMAIL_*` or `SMTP_*`, so no mail is sent. **Never use
`railway run`**: it passes in the live database and mail settings. The server fills
the rider pool of the copy when it starts, which is harmless.

### Check after the scripts ran

```bash
node backend/scripts/snapshot-horse-appearance.mjs --compare=<snapshot> [--allow-ids=1,2]
```

It must exit with 0. `--allow-ids` is for horses whose shown color was corrected on
purpose; it excuses the coat and the picture, never a gene or a parent. The hidden
records are left out because the scripts fill them. `starterChosenSinceIds` and
`bornSinceIds` are normal play. Anything in `different` or `missingIds` stops the
switch.

### Way back for damaged coats

Only when stored coats are wrong. A problem in the release itself is undone by
reverting its commit, not here.

1. Take a second snapshot, so this step can be undone too.
2. Take the ids from `different`. Restore only those horses, dry run first:

   ```bash
   node backend/scripts/snapshot-horse-appearance.mjs --restore=<snapshot> --ids=1,2
   node backend/scripts/snapshot-horse-appearance.mjs --restore=<snapshot> --ids=1,2 --apply --confirm-database=<database>
   ```

3. It writes back `phenotype`, `colorGenotype` and `imageUrl` and nothing else, so
   a sale, a new name or a foal since then stays. If any horse is listed in
   `blocked`, nothing was written: look at that horse before leaving its id out.
   `starterChosenSince` means its player picked a breed, and it keeps its new coat.
4. A horse in `changedDuringRunIds` was skipped. Look at it, then run again. The
   last run must write 0.
5. Run the hidden fill-in scripts, then the shade alignment, again for the
   restored horses: the hidden values were fitted to the coat they had before.
6. Foals in `foalsBornSinceIds` keep the coat they were born with. Record them.
7. If a migration renamed colors or pictures since the snapshot, check the
   restored horses' names and pictures by hand.

The script accepts only a snapshot of a database with the same name. To rehearse
this on the copy, take a snapshot of the copy itself.

### Clean up

`dropdb equoria_rehearsal` when the rehearsal is over. Delete the dump and the
snapshots after seven clean days on the new release.

## Out of scope

- General database engine/storage migrations
- JWT signing-secret rotation
- Permission to raise rate limits, disable controls, mutate production, or perform rollback

Use `docs/SECURITY_TESTING.md`, current schema/migrations, official vendor
guidance, and platform configuration for those concerns.

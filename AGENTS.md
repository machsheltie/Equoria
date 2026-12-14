# AGENTS.md — Equoria

Browser-based horse breeding/sim game. Monorepo: `backend/` Express ESM
(.mjs) + Prisma (packages/database) + PostgreSQL + Redis; `frontend/` React
19 + Vite + TS; Jest 30 (multiple configs — root jest.config.js selects
projects) + Playwright (`playwright.config.ts`, beta gate:
`playwright.beta-readiness.config.ts`). Deployed on Railway. Node >= 22.

## Commands

- Backend tests: `npm run test:backend:targeted -- <path-to-test>` while
  working; full suite: `npm run test:backend:full` (sharded; GitHub runs
  the full gate, pre-push runs only the changed tests). The serial `npm run test:backend` runs out of memory on the dev
  machine before it finishes.
- Frontend tests: `npm run test:frontend` · Types: `npm run typecheck`
- Lint: `npm run lint` · E2E: `npm run test:e2e:beta-readiness`
- Doctrine gates: `bash scripts/doctrine-checks/run-all.sh` (must exit 0)

## Roles (more than one tool reads this file — follow the entry that matches you)

- **Codex (GPT-5.6 Sol/Terra) and Dot (ChatGPT agent): your permissions
  depend on the task you were given.** Read the task first and act in the
  matching mode.
  - **Adversarial review or audit:** read-only. Make no edits, commits or
    pushes, and never modify tests. Review for correctness and security
    only; style and architecture taste are out of scope. Every finding
    needs file:line and a concrete failure scenario. Reviews end with
    exactly `VERDICT: APPROVED` or `VERDICT: REVISE`; audits end with
    `AUDIT: PASS` or `AUDIT: CONCERNS`.
  - **Any other task** (implementing, fixing, research, writing docs or
    data, art and assets): you may edit files, commit and push to git, as
    the task requires. Follow the same rules as the implementer: CLAUDE.md
    (test integrity, laptop and process budget, files and worktrees),
    `.claude/rules/`, and this file. Work in your own git worktree rather
    than the shared main checkout, run only the affected tests and the
    doctrine gates before pushing, never use `--no-verify` or `git stash`,
    and never change an existing test just to make it pass.
  - **Cloud-only development exception (Dot / ChatGPT; owner-authorized
    2026-12-12):** For implementation tasks when a local checkout or shell is
    unavailable, use GitHub's repository API on a dedicated `dot/` task branch
    created from current `master`. The local-worktree and local pre-push test
    requirements above are replaced for this cloud-only workflow by an isolated
    remote branch and mandatory pre-merge verification in GitHub Actions.
    Open a draft PR to `master` and explicitly disclose that local hooks and
    tests were not run. Verify the exact candidate revision against the full
    Equoria Quality Gate, Doctrine Gate and all other applicable required CI
    checks. Confirm the affected tests actually ran and passed; a skipped,
    cancelled, missing, stale or unrelated result is not evidence. If CI cannot
    run an applicable test or gate, obtain equivalent verification from a
    local agent before marking the PR ready. Fix failures on the task branch
    without weakening tests or checks; rerun verification after changes.
    A separate agent must independently review the final candidate before
    merge. Never write implementation directly to `master`, bypass branch
    protection, self-approve, merge with outstanding checks, or touch a live
    database through this exception. The exception does not authorize merging
    or deploying without the existing team approval and release gates, nor
    change local agents' hooks, process budget, or test requirements. Explicit
    adversarial review/audit assignments remain strictly read-only.
  - **Questions for Stacey (every agent):** never ask her in chat. Each
    question is one note in `Equoria-Vault/02_Projects/Owner_Questions/`;
    read `README - How to ask Stacey.md` there first. Codex and Gemini queue
    with `node C:/Users/heirr/AppData/Local/Temp/equoria-team/desk/owner-q.mjs new`
    (2–4 options, recommended first, plain English, no code names). Dot
    copies `_Drafts/_TEMPLATE - copy me.md` into `_Drafts/`. She answers in
    the Base `Questions for Stacey`; the orchestrator applies it to
    `rulings.md` and the bead, and the note shows `status: applied` with the
    ruling (search `askedBy: <you>` or the Base's "By agent" view).
  - **Token budget (every agent):** one chat or thread per task; before
    closing it, write a handoff note to `Equoria-Vault/06_Handoffs/` and
    start fresh from it. Search large files and logs instead of opening them
    whole. Details: `Equoria-Vault/02_Projects/Antigravity_Session_Hygiene.md`.
  - **Handoffs say what done looks like (every agent):** every handoff note
    has a **Done when** table listing each point the next agent must address
    (each next step, each review or audit concern, each question), with its
    status: `done` with where, `open`, or `not doing` with the reason. When
    you answer another agent's handoff, carry every one of its points into
    your table and never drop one silently. Work is not finished while an
    item is `open` (Stacey, 2026-12-14).
  - Never review your own work: a change you made gets its adversarial
    review from a different agent.
- **Claude Code (Fable 5): IMPLEMENTER.** Your full operating instructions
  are in CLAUDE.md (the constitution), which takes precedence over this
  file for you. Evidence blocks required for every finding you claim fixed.

## Repo rules that bite

- ESM everywhere in backend (.mjs); no require().
- All player-state mutations must be inside Prisma transactions.
- Findings go in docs/audits/2026-07-cleanup/FINDINGS.md — never create
  new report files at repo root.

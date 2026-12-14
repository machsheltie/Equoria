# Task 3 report — truthful frontend API-derived contracts

Bead: `Equoria-q4uem.20`
Branch: `bead/Equoria-q4uem-followup`

## Inherited RED

Before the production edits, the required narrow command was recorded as RED:

```text
npm run typecheck:frontend-tests
```

It failed because the training consumers still referenced the missing
`TrainableHorseView` contract. That RED is inherited from the continuation
handoff; this report does not modify the contract test to make it pass.

## GREEN evidence

All commands below were run through the shared `run-locked.mjs` runner, one at
a time, unless noted otherwise.

```text
npm run typecheck:frontend-tests
exit=0
```

```text
npm run test:frontend -- --run \
  src/lib/utils/__tests__/training-utils.test.ts \
  src/lib/utils/__tests__/training-utils.eligibility.test.ts \
  src/components/training/__tests__/EligibilityFilter.test.tsx \
  src/components/training/__tests__/EligibilityIndicator.test.tsx \
  src/hooks/api/__tests__/useBreeding.story-8-6.test.tsx \
  src/lib/api/__tests__/types.contract.test.ts
exit=0 — 6 files passed, 174 tests passed
```

```text
npm run typecheck
exit=0
```

Changed-file formatting and lint checks also pass:

```text
node frontend/node_modules/prettier/bin/prettier.cjs --check <changed Task 3 files>
exit=0 — All matched files use Prettier code style!

node node_modules/eslint/bin/eslint.js <changed Task 3 files>
exit=0
```

`git diff --check` passes.

## Scope completed

- Added compile-time assertions that `BreedRequest` rejects `userId` and
  `studFee`, and that a valid pregnancy `BreedResponse` does not require a
  `foal`.
- Kept canonical breeding request/response and endpoint DTO ownership in
  `frontend/src/lib/api/types.ts`.
- Replaced the local training entity-shaped `Horse` type with the API-derived
  `TrainableHorseView` and updated its consumers/tests.
- Removed dead horse/foal type modules and stale breeding request/response
  exports after confirming zero production imports.
- Removed the dead `isLegendary` cast/branch while retaining typed
  championship behavior.
- Removed the dead immediate-foal invalidation path while keeping pregnancy
  `foal` optional.

## Concerns

No open Task 3 correctness concerns remain. The shared runner emitted its
known Node shell-argument deprecation warning; the commands themselves exited
successfully.

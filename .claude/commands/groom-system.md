# Groom System Documentation

**Skill:** `/groom-system`
**Purpose:** Load groom system implementation details and API specs

---

## When to Use This Skill

Invoke this skill when:

- Working on groom-related endpoints
- Understanding groom mechanics
- Debugging groom interactions
- Adding groom features
- Testing groom API

---

## Groom System Overview

The groom system manages professional caretakers for foals with:

- Age-based foal care (birth to 3 years)
- Skill/personality combinations
- Assignment priorities
- Interaction tracking
- Daily care limits

---

## Quick API Reference

### Endpoints

All groom routes are mounted under `/api/v1` and need a signed-in player
(see `backend/app/routers.mjs`).

- `GET /api/v1/groom-marketplace` - Grooms for hire (`POST /api/v1/groom-marketplace/hire` hires one)
- `POST /api/v1/groom-assignments` - Assign a groom to a horse (`groomId`, `horseId`, optional `replacePrimary`)
- `GET /api/v1/groom-assignments` - The player's assignments; `DELETE /api/v1/groom-assignments/:assignmentId` ends one
- `POST /api/v1/grooms/care/:horseId/groom` - "Groom horse", the daily care press
- `GET /api/v1/grooms/user/:userId` - Get user's grooms

Retired, do not use: `POST /api/grooms/hire` (404), `POST /api/grooms/assign` (404,
replaced by `POST /api/v1/groom-assignments`), `POST /api/v1/grooms/interact` (410,
replaced by "Groom horse"; the unversioned /api/grooms/* paths are unmounted and 404), `GET /api/grooms/definitions` (404).

### Tests

- `backend/modules/grooms/__tests__/`

---

**Load the live implementation:**

```bash
# Routes (each route file lists its endpoints)
ls backend/modules/grooms/routes/

# Services
ls backend/modules/grooms/services/
```

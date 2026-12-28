/**
 * Club Routes (19B-3)
 * All club + election endpoints under /api/clubs.
 */

import express from 'express';
import { body, query } from 'express-validator';
import {
  clubCategoryMaxLength,
  clubStatementMaxLength,
  clubTypes,
} from '../../../constants/clubTextLimits.mjs';
import {
  getClubs,
  getMyClubs,
  getClub,
  joinClub,
  leaveClub,
  getElections,
  getOpenElectionsCount,
  nominate,
  vote,
  getElectionResults,
  transferLeadership,
} from '../controllers/clubController.mjs';
import {
  getMyClubPrestige,
  getNamedClubs,
  makePrestigePiece,
} from '../controllers/clubPrestigeController.mjs';
import { getPresidentVoteResults } from '../controllers/clubVoteResultsController.mjs';
// Equoria-jk9oj.2: declare auth at the router that OWNS these mutations rather
// than inferring it from the authRouter mount comment. Idempotent with the
// mount-level authenticateToken; the guard travels with the file if re-mounted.
import { authenticateToken } from '../../../middleware/auth.mjs';
import { checkRequiredText, checkText, refuseInvalid } from '../validators/playerText.mjs';
import { isIdNumber } from '../validators/addressId.mjs';

const router = express.Router();
router.use(authenticateToken);

const handleValidation = refuseInvalid('clubRoutes');

// Static election routes BEFORE /:id to avoid route conflicts
router.get('/elections/open-count', getOpenElectionsCount);

router.post(
  '/elections/:id/nominate',
  [
    checkText(body('statement').optional(), 'statement', clubStatementMaxLength),
    refuseInvalid('clubRoutes', 'textNotAccepted'),
  ],
  nominate,
);

router.post(
  '/elections/:id/vote',
  [
    body('candidateId').custom(isIdNumber).withMessage('candidateId must be a positive integer'),
    handleValidation,
  ],
  vote,
);

router.get('/elections/:id/results', getElectionResults);

// No route here creates a club: only the Owner does, in the Steward's Office (Equoria-nsgsk).
router.get(
  '/',
  [
    query('type')
      .optional()
      .custom(type => clubTypes.includes(type))
      .withMessage('Invalid type'),
    checkText(query('category').optional(), 'category', clubCategoryMaxLength),
    handleValidation,
  ],
  getClubs,
);
router.get('/mine', getMyClubs);
router.get('/prestige', getMyClubPrestige);
router.get('/prestige/named', getNamedClubs);
router.get('/:id', getClub);

router.post('/:id/join', joinClub);
router.delete('/:id/leave', leaveClub);
router.patch(
  '/:id/transfer-leadership',
  [checkRequiredText(body('newPresidentId'), 'newPresidentId', 100), handleValidation],
  transferLeadership,
);
router.post(
  '/:id/prestige-piece',
  [
    body('prestigeQuarterId')
      .custom(isIdNumber)
      .withMessage('prestigeQuarterId must be a positive integer'),
    handleValidation,
  ],
  makePrestigePiece,
);
// Read only: nobody starts a club vote by hand (Q-DESK-1002, Equoria-82i2l).
router.get('/:id/elections', getElections);
router.get('/:id/vote-results', getPresidentVoteResults);

export default router;

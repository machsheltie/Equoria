/**
 * The Breeding Specialists (Equoria-omqzc.5, .6), mounted at /api/v1/breeding-specialists.
 *
 *   GET  /                    → who takes orders now, with a price
 *   GET  /mine                → the specialist's own price, open or closed, and report count
 *   PUT  /mine                → { price, isOpen }: save them
 *   GET  /reports?mareId=     → the reports on a mare, for her owner
 *   GET  /reports/:reportId   → one report, for the mare's owner
 *   POST /:id/reports         → { mareId, stallionId, price }: order a report
 *
 * CSRF comes from the authRouter (routers.mjs). The player is always the signed-in one; no route
 * takes a player id. Keep the literal paths above any GET /:id.
 */

import express from 'express';
import { body, param, query } from 'express-validator';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import { authenticateToken } from '../../../middleware/auth.mjs';
import {
  financialRateLimiter,
  mutationRateLimiter,
  queryRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { handleValidationErrors } from '../../../middleware/validationErrorHandler.mjs';
import {
  getDesk,
  getMareReports,
  getReport,
  getSpecialists,
  postReport,
  putDesk,
} from '../controllers/breedingSpecialistController.mjs';
import { isReportPrice } from '../services/specialistDesk.mjs';

const router = express.Router();
router.use(authenticateToken);

const isId = (chain, name) => {
  const message = `${name} must be a positive integer`;
  return chain
    .custom(value => !Array.isArray(value))
    .withMessage(message)
    .bail()
    .isInt({ min: 1, max: maxPostgresInt })
    .withMessage(message);
};
const paging = [
  query('page').optional().isInt({ min: 1, max: 100000 }).withMessage('page must be 1-100000'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit must be 1-100'),
];

router.get('/', queryRateLimiter, paging, handleValidationErrors, getSpecialists);
router.get('/mine', queryRateLimiter, getDesk);
router.put(
  '/mine',
  mutationRateLimiter,
  [
    body('price')
      .custom(isReportPrice)
      .withMessage('Name a whole price from 0 to 2,147,483,647 EQ.'),
    body('isOpen')
      .custom(value => typeof value === 'boolean')
      .withMessage('isOpen must be true or false'),
  ],
  handleValidationErrors,
  putDesk,
);
router.get(
  '/reports',
  queryRateLimiter,
  [isId(query('mareId'), 'mareId'), ...paging],
  handleValidationErrors,
  getMareReports,
);
router.get(
  '/reports/:reportId',
  queryRateLimiter,
  [isId(param('reportId'), 'reportId')],
  handleValidationErrors,
  getReport,
);
router.post(
  '/:id/reports',
  financialRateLimiter,
  [
    isId(param('id'), 'id'),
    isId(body('mareId'), 'mareId'),
    isId(body('stallionId'), 'stallionId')
      .bail()
      .custom((stallionId, { req }) => Number(stallionId) !== Number(req.body.mareId))
      .withMessage('Choose two different horses to compare.'),
  ],
  handleValidationErrors,
  postReport,
);

export default router;

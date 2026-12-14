import express from 'express';

import {
  mutationRateLimiter,
  queryRateLimiter,
} from '../../../middleware/rateLimiting/rateLimiterCatalog.mjs';
import { rejectPollutedRequest } from './_validators.mjs';
import {
  assignHorseToCustomBarn,
  createCustomBarn,
  deleteCustomBarn,
  grantCustomBarnSlots,
  listCustomBarnRoster,
  renameCustomBarn,
  setActiveCustomBarn,
  unassignHorseFromCustomBarn,
} from '../services/customBarnService.mjs';

const router = express.Router();
export const adminCustomBarnRouter = express.Router();

function positiveInt(value) {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 2147483647 ? parsed : null;
}

function positiveWholeNumber(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 2147483647 ? value : null;
}

function sendError(res, error) {
  if (error?.statusCode) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
      ...(error.code ? { code: error.code } : {}),
    });
  }
  throw error;
}

function ownedAction(handler) {
  return async (req, res, next) => {
    try {
      const data = await handler(req);
      return res
        .status(data?.created ? 201 : 200)
        .json({ success: true, data: data?.value ?? data });
    } catch (error) {
      try {
        return sendError(res, error);
      } catch (unexpected) {
        return next(unexpected);
      }
    }
  };
}

router.get(
  '/',
  queryRateLimiter,
  ownedAction(async req => listCustomBarnRoster(req.user.id)),
);

router.post(
  '/',
  mutationRateLimiter,
  rejectPollutedRequest,
  ownedAction(async req => ({
    created: true,
    value: await createCustomBarn({ userId: req.user.id, name: req.body?.name }),
  })),
);

router.delete(
  '/active',
  mutationRateLimiter,
  ownedAction(async req => setActiveCustomBarn({ userId: req.user.id, barnId: null })),
);

router.delete(
  '/horses/:horseId',
  mutationRateLimiter,
  ownedAction(async req => {
    const horseId = positiveInt(req.params.horseId);
    if (horseId === null) {
      return Promise.reject(Object.assign(new Error('Invalid horse id.'), { statusCode: 400 }));
    }
    return unassignHorseFromCustomBarn({ userId: req.user.id, horseId });
  }),
);

router.put(
  '/:id/active',
  mutationRateLimiter,
  ownedAction(async req => {
    const barnId = positiveInt(req.params.id);
    if (barnId === null) {
      return Promise.reject(Object.assign(new Error('Invalid barn id.'), { statusCode: 400 }));
    }
    return setActiveCustomBarn({ userId: req.user.id, barnId });
  }),
);

router.put(
  '/:id/horses/:horseId',
  mutationRateLimiter,
  ownedAction(async req => {
    const barnId = positiveInt(req.params.id);
    const horseId = positiveInt(req.params.horseId);
    if (barnId === null || horseId === null) {
      return Promise.reject(
        Object.assign(new Error('Invalid barn or horse id.'), { statusCode: 400 }),
      );
    }
    return assignHorseToCustomBarn({ userId: req.user.id, barnId, horseId });
  }),
);

router.patch(
  '/:id',
  mutationRateLimiter,
  rejectPollutedRequest,
  ownedAction(async req => {
    const barnId = positiveInt(req.params.id);
    if (barnId === null) {
      return Promise.reject(Object.assign(new Error('Invalid barn id.'), { statusCode: 400 }));
    }
    return renameCustomBarn({ userId: req.user.id, barnId, name: req.body?.name });
  }),
);

router.delete(
  '/:id',
  mutationRateLimiter,
  ownedAction(async req => {
    const barnId = positiveInt(req.params.id);
    if (barnId === null) {
      return Promise.reject(Object.assign(new Error('Invalid barn id.'), { statusCode: 400 }));
    }
    return deleteCustomBarn({ userId: req.user.id, barnId });
  }),
);

adminCustomBarnRouter.post(
  '/slots/grant',
  mutationRateLimiter,
  rejectPollutedRequest,
  ownedAction(async req => {
    const targetUserId =
      typeof req.body?.targetUserId === 'string' && req.body.targetUserId.trim()
        ? req.body.targetUserId
        : null;
    const amount = positiveWholeNumber(req.body?.amount);
    if (!targetUserId || amount === null) {
      return Promise.reject(
        Object.assign(new Error('A player and positive slot amount are required.'), {
          statusCode: 400,
        }),
      );
    }
    return grantCustomBarnSlots({
      actor: { id: req.user.id, role: req.user.role },
      targetUserId,
      amount,
      reason: req.body?.reason,
    });
  }),
);

export default router;

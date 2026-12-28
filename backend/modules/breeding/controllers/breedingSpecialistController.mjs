import { PriceChangedError, requestKeyRefusal, sendPriceChanged } from '../../economy/index.mjs';
import { readDesk, saveDesk } from '../services/specialistDesk.mjs';
import { orderReport } from '../services/specialistOrder.mjs';
import { listMareReports, listSpecialists, readReport } from '../services/specialistReports.mjs';
import { BookingRefusal } from '../services/studBookingShared.mjs';

/**
 * Answer with the data `action` returns, or with its refusal. Anything else goes to the error
 * handler, whose words are its own: an error's text may name a horse's id.
 */
const answerWith =
  (action, status = 200) =>
  async (req, res, next) => {
    try {
      return res.status(status).json({ success: true, data: await action(req) });
    } catch (error) {
      if (error instanceof PriceChangedError) {
        return sendPriceChanged(res, error);
      }
      if (error instanceof BookingRefusal) {
        return res.status(error.status).json(error.body);
      }
      return next(error);
    }
  };

const pagingOf = ({ page = 1, limit = 50 }) => ({ page: Number(page), limit: Number(limit) });

/** GET /breeding-specialists */
export const getSpecialists = answerWith(req => listSpecialists(req.user.id, pagingOf(req.query)));

/** GET /breeding-specialists/mine */
export const getDesk = answerWith(req => readDesk(req.user.id));

/** PUT /breeding-specialists/mine  { price, isOpen } */
export const putDesk = answerWith(req =>
  saveDesk(req.user.id, { price: req.body.price, isOpen: req.body.isOpen }),
);

/** GET /breeding-specialists/reports?mareId= */
export const getMareReports = answerWith(req =>
  listMareReports(req.user.id, Number(req.query.mareId), pagingOf(req.query)),
);

/** GET /breeding-specialists/reports/:reportId */
export const getReport = answerWith(async req => ({
  report: await readReport(req.user.id, Number(req.params.reportId)),
}));

const order = answerWith(
  async req => ({
    report: await orderReport({
      clientId: req.user.id,
      specialistId: Number(req.params.id),
      mareId: Number(req.body.mareId),
      stallionId: Number(req.body.stallionId),
      price: req.body.price,
      requestKey: req.get('Idempotency-Key').trim(),
    }),
  }),
  201,
);

/**
 * POST /breeding-specialists/:id/reports  { mareId, stallionId, price }, where `price` is what the
 * button showed. Header: Idempotency-Key names one press of it, so a repeat brings the same report.
 */
export function postReport(req, res, next) {
  const refusal = requestKeyRefusal(req.get('Idempotency-Key')?.trim());
  if (refusal) {
    return res.status(refusal.status).json({ success: false, message: refusal.message });
  }
  return order(req, res, next);
}

/**
 * Whether the Premium Shop sells anything (Equoria-li9s4.13). It stays Coming soon until all four
 * of its parts work (Q-DESK-621), so the server's purchases are closed too.
 *
 * `premiumShopIsOpen` is the one switch: opening the shop (Equoria-li9s4.12) sets it to true. No
 * environment variable, table or request changes it. Every route that sells for Premium Tokens
 * takes `requirePremiumShopOpen`, after the sign-in check.
 */

export const premiumShopIsOpen = false;

/**
 * The Express app setting that, when code sets it on an app, stands in for the switch on that app.
 * The server sets it nowhere; the tests of what the shop sells once open do.
 */
export const premiumShopOpenSetting = 'premiumShopIsOpen';

/** For a purchase route: while the shop is closed, nothing is read or changed. */
export function requirePremiumShopOpen(req, res, next) {
  if ((req.app.get(premiumShopOpenSetting) ?? premiumShopIsOpen) === true) {
    return next();
  }
  return res.status(409).json({
    success: false,
    message: 'The Premium Shop is not open yet.',
    data: { code: 'premiumShopClosed' },
  });
}

/**
 * The wardrobe grant, as Bridleway Clothiers reaches it (Equoria-e31ko.4).
 *
 * The purchase must call the users module's write seam `grantAttireEntryTx` (avatar
 * design draft D-08, X-04). The economy module cannot import the users barrel: users
 * already imports grooms and horses, which import economy, and the module gate (R1)
 * forbids the cycle. So, as with the crafted-tack, staff and horses ports, the
 * application layer fills this port at start-up with the users barrel's seam
 * (backend/app/routers.mjs, `registerClothiersGrant(grantAttireEntryTx)`), and the
 * purchase file imports the seam from here under its own name, so R6's call-shape
 * rules check every call exactly as they would a barrel import.
 *
 * The forwarder keeps the seam's contract: it resolves to `undefined`, it hands back
 * nothing the seam returns, and a refusal propagates untouched to abort the caller's
 * transaction. Until the port is filled it refuses every grant (fail closed), so no
 * coins can move without a wardrobe entry.
 */

let filledGrant = null;

/** Fill the port at start-up. Rebuilding routers may register the same function again. */
export function registerClothiersGrant(grant) {
  if (typeof grant !== 'function') {
    throw new TypeError('registerClothiersGrant needs the wardrobe grant function');
  }
  if (filledGrant !== null && filledGrant !== grant) {
    throw new Error('Bridleway Clothiers grant port is already filled');
  }
  filledGrant = grant;
}

/**
 * @param {object} tx the caller's Prisma transaction client
 * @param {{userId: string, itemId: string, color: string, origin: string, originRef: string|null}} piece
 * @returns {Promise<undefined>}
 */
export async function grantAttireEntryTx(tx, piece) {
  if (filledGrant === null) {
    throw new Error('Bridleway Clothiers cannot add to the wardrobe: the grant port is not filled');
  }
  await filledGrant(tx, piece);
}

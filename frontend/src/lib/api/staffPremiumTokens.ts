/**
 * The Owner's Premium Token gifts in the Steward's Office (Equoria-li9s4.2).
 */

import { apiClient } from '../http/apiClient.js';

const base = '/api/v1/admin/premium-tokens';

export interface TokenGift {
  id: number;
  tokens: number;
  /** A code for where the tokens came from. It picks the words and is never shown. */
  from: string;
  givenAt: string;
  takenBack: { taken: number; writtenOff: number } | null;
}

export interface PlayerTokens {
  username: string;
  /** False for a staff account, which cannot receive tokens. */
  isPlayer: boolean;
  balance: number;
  /** Newest first, monthly tokens too. */
  gifts: TokenGift[];
}

export interface NewTokenGift {
  tokens: number;
  /** The newest gift the page shows; the server refuses when there has been another since. */
  lastGiftId: number | null;
}

const pathOf = (userId: string) => `${base}/${encodeURIComponent(userId)}`;

export const staffPremiumTokensApi = {
  player: (userId: string) => apiClient.get<PlayerTokens>(pathOf(userId)),
  /** `requestId` names one gift: the server does not give again for a repeat of it. */
  give: (userId: string, gift: NewTokenGift, requestId: string) =>
    apiClient.post<{ entryId: number; tokens: number }>(`${pathOf(userId)}/gifts`, gift, {
      headers: { 'Idempotency-Key': requestId },
    }),
  takeBack: (userId: string, giftId: number) =>
    apiClient.post<{ taken: number; writtenOff: number }>(
      `${pathOf(userId)}/gifts/${giftId}/take-back`,
      {}
    ),
};

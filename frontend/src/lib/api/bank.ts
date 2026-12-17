/**
 * Bank API client (Equoria-rfsml).
 *
 *   POST /api/v1/bank/claim          → Claim weekly reward
 *   GET  /api/v1/bank/claim-status   → Check claim availability
 *   GET  /api/v1/users/transactions  → Transaction history
 */

import { apiClient } from '../http/apiClient.js';

export interface WeeklyClaimResponse {
  amount: number;
  newBalance: number;
  nextClaimDate: string;
}

export interface ClaimStatusResponse {
  canClaim: boolean;
  nextClaimDate: string | null;
  rewardAmount: number;
  /** Bank weeks an outage took whole, paid with the next claim (Equoria-puj1e.5). */
  owedClaims?: number;
  /** Everything the next claim pays: this week's reward if open, plus owed weeks. */
  claimAmount?: number;
}

export interface TransactionHistoryItem {
  id: number;
  type: 'credit' | 'debit';
  amount: number;
  category: string;
  description: string;
  balanceAfter: number | null;
  metadata: Record<string, unknown>;
  timestamp: string;
}

export interface TransactionHistoryResponse {
  transactions: TransactionHistoryItem[];
  total: number;
  page: number;
  pageSize: number;
  /** Keyset paging: `nextCursor` asks for the next-older rows (null on the last page). */
  pageInfo?: { nextCursor: string | null; hasMore: boolean };
}

export const bankApi = {
  claimWeekly: () => apiClient.post<WeeklyClaimResponse>('/api/v1/bank/claim', {}),
  getClaimStatus: () => apiClient.get<ClaimStatusResponse>('/api/v1/bank/claim-status'),
  getTransactions: (page = 1, pageSize = 20) =>
    apiClient.get<TransactionHistoryResponse>(
      `/api/v1/users/transactions?page=${page}&pageSize=${pageSize}`
    ),
  /** One newest-first page; pass the previous page's `nextCursor` for the older one. */
  getTransactionPage: (cursor: string | null, pageSize = 20) =>
    apiClient.get<TransactionHistoryResponse>(
      `/api/v1/users/transactions?pageSize=${pageSize}${
        cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
      }`
    ),
};

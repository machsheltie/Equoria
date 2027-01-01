/**
 * Stud breeding from the stallion's page (Equoria-q4uem.9).
 *
 * Owner rulings 2026-10-26/27 (q89-q95, q104-q110): no Breeding Hall. A
 * stallion's page carries "Breed to <name> (<fee>)" and a mare picker; her own
 * stallion breeds free at once, a Public Stud breeds at once for the fee, a
 * Private Stud receives a request. Another player's horse is the same horse
 * page in visitor mode.
 *
 *   GET    /api/v1/horses/:id/visit           — any horse as a visitor sees it
 *   POST   /api/v1/horses/:id/stud-listing    — stand a stallion at stud { studFee, mode }
 *          ?feeOnly=true                      — his fee alone { studFee }, 409 when not at stud
 *          ?modeChange=true                   — his mode { mode, studFee? }, 409 when not at stud
 *          ?newListing=true                   — 409 when he is at stud already
 *   DELETE /api/v1/horses/:id/stud-listing    — take him off stud
 *   POST   /api/v1/horses/foals               — breed her own pair { sireId, damId }
 *   POST   /api/v1/studs/:sireId/bookings     — Public Stud { damId, expectedStudFee }
 *   POST   /api/v1/studs/:sireId/requests     — Private Stud { damId, expectedStudFee }
 *   GET    /api/v1/studs/requests             — ?role=incoming|outgoing&sireId=&damId=
 *   POST   /api/v1/studs/requests/:id/(approve|reject|cancel)
 */

import { apiClient } from '../http/apiClient.js';
import type { HealthBand } from '@/lib/healthWords';
import type { HairLine } from './types';
import type { HorseGaitScores } from '@/hooks/api/useGaits';
import type { HorseConformation } from '@/hooks/api/useConformation';

export type StudMode = 'public' | 'private';
/** Where a horse stands: not at stud, or in one of the two stud modes. */
export type StudStanding = 'none' | StudMode;

/**
 * What the player changed on a stud listing, and only that: whatever is left out stays as the
 * server has it, which can be another than the page showed. `isNew` when the page showed him
 * as not at stud; he is Public then without a mode.
 */
export type StudChange =
  | { isNew: true; fee: number; mode?: StudMode }
  | { isNew?: undefined; fee: number; mode?: undefined }
  | { isNew?: undefined; fee?: number; mode: StudMode };

/** The listing as it was written. */
export interface StudAnswer {
  studStatus: string;
  studFee: number;
}

/** A horse as any player may see it (backend app/queries/horseVisitQuery.mjs). */
/** A named trait a player may see: authored label, never the rarity. */
export interface VisitTrait {
  key: string;
  label: string | null;
  type: 'positive' | 'negative' | null;
  description: string | null;
}

/** Visitors see everything on a horse's page, read-only (owner ruling q205, 2026-10-28). */
export interface HorseVisitWholePage {
  shade?: string | null;
  /** The white pattern that shows on the coat, in words (Q-DESK-1088 A). */
  whitePattern?: string | null;
  /** Mane, tail and feathering in words (Q-DESK-1012 A). */
  hairLines?: HairLine[];
  faceMarking?: string | null;
  legMarkings?: Record<string, string> | null;
  /** The marking words the coat has: only the ones that are true (Equoria-bj9pb). */
  advancedMarkings?: Record<string, boolean> | null;
  modifiers?: Record<string, boolean> | null;
  dateOfBirth?: string | null;
  temperament?: string | null;
  showRecord?: {
    wins: number;
    secondPlaces: number;
    thirdPlaces: number;
    winnings: number;
    points: number;
  };
  careTeam?: Record<'trainer' | 'groom' | 'rider', { name: string; starLevel: string } | null>;
  /** Revealed and dormant traits by name; hidden traits as a count only (q174 / q213). */
  traitDiscovery?: {
    positive: VisitTrait[];
    negative: VisitTrait[];
    dormant: VisitTrait[];
    hiddenCount: number;
    /** Still-hidden traits by name: the game owner only (Equoria-w4bvy). */
    hidden?: VisitTrait[];
  };
  // The rest of the owner's page, read-only (q205; coordinator directive
  // 2026-10-28): each section of the visitor page reads its data from here.
  feedHealth?: HealthBand;
  bondScore?: number | null;
  breedId?: number | null;
  breedRegistrationStatus?: 'eligible' | 'ineligible' | null;
  disciplineScores?: Record<string, number>;
  conformation?: HorseConformation | null;
  gaitScores?: HorseGaitScores | null;
  currentTitle?: string | null;
  titlePoints?: number;
  breedingValueBoost?: number;
  /** The first 24 foals, the true total and the cursor for the rest (Equoria-vdsgk.2). */
  offspring?: { id: number; name: string }[];
  offspringTotal?: number;
  offspringNextCursor?: string | null;
}

export interface HorseVisit extends HorseVisitWholePage {
  id: number;
  name: string;
  breed: string | null;
  sex: string;
  age: number | null;
  colorName: string | null;
  imageUrl: string | null;
  stats: Record<string, number>;
  revealedTraits: { positive: string[]; negative: string[] };
  displayedHealth: string | null;
  sire: { id: number; name: string } | null;
  dam: { id: number; name: string } | null;
  owner: { username: string } | null;
  isOwn: boolean;
  stud: { mode: StudMode; fee: number } | null;
  forSale: boolean;
  salePrice: number | null;
}

export type StudRequestStatus = 'PENDING' | 'COMPLETED' | 'DECLINED' | 'CANCELLED';

export interface StudRequest {
  id: number;
  status: StudRequestStatus;
  fee: number;
  createdAt: string;
  resolvedAt: string | null;
  declineReason: string | null;
  sire: { id: number | null; name: string };
  dam: { id: number | null; name: string };
  counterparty: { username: string };
}

export interface StudRequestList {
  requests: StudRequest[];
}

export interface StudRequestQuery {
  role: 'incoming' | 'outgoing';
  sireId?: number;
  damId?: number;
}

function requestQuery({ role, sireId, damId }: StudRequestQuery): string {
  const params = new URLSearchParams({ role, limit: '100' });
  if (sireId) params.set('sireId', String(sireId));
  if (damId) params.set('damId', String(damId));
  return params.toString();
}

export const studsApi = {
  visit: (horseId: number, options?: RequestInit) =>
    apiClient.get<HorseVisit>(`/api/v1/horses/${horseId}/visit`, options),

  /**
   * Saves a stud listing as the player changed it (Equoria-aqxv4.6). The mark says what the
   * page knew, and the server writes nothing when that is no longer so: `alreadyAtStud` for a
   * new listing of one who is at stud by now, `notAtStud` for a change to one who has left.
   */
  saveStudListing: (horseId: number, { isNew, fee, mode }: StudChange, options?: RequestInit) => {
    const change = mode ? 'modeChange' : 'feeOnly';
    return apiClient.post<StudAnswer>(
      `/api/v1/horses/${horseId}/stud-listing?${isNew ? 'newListing' : change}=true`,
      { studFee: fee, mode },
      options
    );
  },

  takeOffStud: (horseId: number, options?: RequestInit) =>
    apiClient.delete<StudAnswer>(`/api/v1/horses/${horseId}/stud-listing`, options),

  breedOwnPair: (sireId: number, damId: number) =>
    apiClient.post<{ foalDueDate?: string }>('/api/v1/horses/foals', { sireId, damId }),

  bookPublicStud: (sireId: number, damId: number, expectedStudFee: number) =>
    apiClient.post<{ foalDueDate?: string }>(`/api/v1/studs/${sireId}/bookings`, {
      damId,
      expectedStudFee,
    }),

  requestPrivateStud: (sireId: number, damId: number, expectedStudFee: number) =>
    apiClient.post<{ requestId: number }>(`/api/v1/studs/${sireId}/requests`, {
      damId,
      expectedStudFee,
    }),

  listRequests: (query: StudRequestQuery) =>
    apiClient.get<StudRequestList>(`/api/v1/studs/requests?${requestQuery(query)}`),

  answerRequest: (requestId: number, answer: 'approve' | 'reject' | 'cancel') =>
    apiClient.post<{ requestId: number }>(`/api/v1/studs/requests/${requestId}/${answer}`, {}),
};

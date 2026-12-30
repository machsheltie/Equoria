/**
 * Training Grounds API client (Equoria-dcpyc.11; the reads are Equoria-dcpyc.10).
 *
 * Path registry:
 *   GET /api/v1/training-grounds?group=&find=&entered=&page=  → TrainingListData
 *   GET /api/v1/training-grounds/:horseId                     → TrainingSheetData
 */

import { apiClient } from '../http/apiClient.js';

export type TrainingGroup = 'ready' | 'trained' | 'noTrainer' | 'ineligible';
export type TrainingReasonKind = 'trained' | 'noTrainer' | 'underAge' | 'retired' | 'badHealth';

interface TrainingHorseBase {
  id: number;
  name: string;
  breed: string | null;
  ageYears: number;
  imageUrl: string | null;
}

interface TrainingStatusFields {
  /** The server's sentence; null for a horse that is ready or has trained. */
  reason: string | null;
  reasonKind: TrainingReasonKind | null;
  /** An ISO instant. */
  nextEligibleAt: string | null;
}

export interface TrainingListHorse extends TrainingHorseBase, TrainingStatusFields {
  /** Discipline names of its entered shows, soonest first. */
  entered: string[];
}

export interface TrainingListData {
  /** The whole stable, whatever the search. */
  counts: Record<TrainingGroup, number>;
  total: number;
  page: number;
  totalPages: number;
  horses: TrainingListHorse[];
}

export interface TrainingShow {
  discipline: string;
  count: number;
  /** Both null: open to every level. Only levelMax null: that level and up. */
  levelMin: number | null;
  levelMax: number | null;
  /** A calendar day, 'YYYY-MM-DD', Eastern; the run is at 3 am. */
  nextRunDay: string;
  standing: number;
  level: number;
  /** The least and the most the next session can reach; null unless the horse is ready. */
  standingAfter: number | null;
  levelAfter: number | null;
  standingAfterHighest: number | null;
  levelAfterHighest: number | null;
  /** The level may pass the show's band while the entry holds. */
  staysInLevel: boolean;
}

export interface TrainingSheetData extends TrainingStatusFields {
  horse: TrainingHorseBase;
  group: TrainingGroup;
  trainer: { name: string } | null;
  gain: number | null;
  care: { fedToday: boolean; shodThisWeek: boolean; hasTack: boolean };
  shows: TrainingShow[];
  disciplines: { name: string; standing: number; level: number }[];
}

export interface TrainingSearch {
  group: TrainingGroup;
  find: string;
  entered: boolean;
}

export const trainingGroundsApi = {
  list: ({ group, find, entered }: TrainingSearch, page: number) => {
    const query = new URLSearchParams({ group, page: String(page) });
    if (find) query.set('find', find);
    if (entered) query.set('entered', 'true');
    return apiClient.get<TrainingListData>(`/api/v1/training-grounds?${query.toString()}`);
  },
  sheet: (horseId: number) =>
    apiClient.get<TrainingSheetData>(`/api/v1/training-grounds/${horseId}`),
};

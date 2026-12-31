/**
 * The Arena's program of Qualifiers, Championships and Invitationals (Equoria-3siaj.6):
 * GET /api/v1/competition/major-events (backend/modules/competition/services/majorEventsView.mjs).
 */

import { apiClient } from '../http/apiClient.js';

/** One event on a line of the program. Every word in it comes from the server. */
export interface MajorEvent {
  showId: number;
  name: string;
  /** "Qualifier", "Championship", "Prestige Invitational" or "Premier Invitational". */
  kind: string;
  /** The Prestige rank it asks for: "Accomplished". */
  rank: string;
  requirement: string;
  entryFee: number;
  prizeNote: string;
  levelMin: number;
  levelMax: number;
  entries: number;
  /** The names of the horses this player entered. */
  enteredHorses: string[];
  /** How many of the horses entry offers hold the rank. */
  horsesWithRank: number;
  rankedHorseIds: number[];
  /** How many hold it and stand outside the Active barn. */
  rankedElsewhere: number;
  /** Its own deadline is past, also while others of its week still take entries. */
  entriesClosed?: true;
}

export interface MajorEventLine {
  /** A discipline, or "Conformation". */
  competition: string;
  showType: 'ridden' | 'conformation';
  events: MajorEvent[];
}

export interface MajorEventWeek {
  /** The next deadline of the events that still take entries. */
  closesAt: string;
  /** Midnight Eastern of the date the shows run on, a few hours before they do. */
  runsOn: string;
  /** At least one of its events takes entries. */
  entriesOpen: boolean;
  lines: MajorEventLine[];
}

export interface MajorEventOpening {
  kind: string;
  rank: string;
  entryFee: number;
  /** The Monday it opens, or null when it opens overnight. */
  opensOn: string | null;
  opensOvernight: boolean;
}

export interface MajorEvents {
  weeks: MajorEventWeek[];
  next: MajorEventOpening[];
  /** The name of the player's Active barn: while there is one, entry offers its horses only. */
  activeBarn: string | null;
  /** The horses the entry windows offer. */
  horses: Array<{ id: number; name: string }>;
}

export const majorEventsApi = {
  get: () => apiClient.get<MajorEvents>('/api/v1/competition/major-events'),
};

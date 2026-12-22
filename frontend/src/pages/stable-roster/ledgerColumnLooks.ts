/**
 * The Ledger's columns as drawn: heading, width and kind, and their order on a
 * phone. Their order on a computer, full names and sorting are in
 * lib/rosterOrder.ts.
 */
import { ledgerColumns, type LedgerColumn } from '@/lib/rosterOrder';

interface LedgerColumnLook {
  heading: string;
  /** In rem, so columns widen with the player's text. The Horse column's is in ledger.css. */
  width: number;
  phoneWidth?: number;
  kind: 'words' | 'number' | 'earnings';
}

const stat = (heading: string): LedgerColumnLook => ({
  heading,
  width: 4.25,
  phoneWidth: 3.75,
  kind: 'number',
});

export const ledgerColumnLooks: Record<LedgerColumn, LedgerColumnLook> = {
  horse: { heading: 'Horse', width: 0, kind: 'words' },
  breed: { heading: 'Breed', width: 8, kind: 'words' },
  sex: { heading: 'Sex', width: 4.75, kind: 'words' },
  age: { heading: 'Age', width: 3.75, kind: 'number' },
  // Horse and these three fill a 375 px screen, so they need no swipe.
  care: { heading: 'Care', width: 6.25, phoneWidth: 5.05, kind: 'words' },
  training: { heading: 'Training', width: 6.25, phoneWidth: 5, kind: 'words' },
  breeding: { heading: 'Breeding', width: 7.25, phoneWidth: 5.1, kind: 'words' },
  color: { heading: 'Color', width: 8.5, kind: 'words' },
  temperament: { heading: 'Temperament', width: 7.75, kind: 'words' },
  precision: stat('PRC'),
  strength: stat('STR'),
  speed: stat('SPD'),
  agility: stat('AGI'),
  intelligence: stat('INT'),
  stamina: stat('STA'),
  balance: stat('BAL'),
  flexibility: stat('FLX'),
  obedience: stat('OBD'),
  focus: stat('FCS'),
  earnings: { heading: 'Earnings', width: 6.5, kind: 'earnings' },
};

/** After the horse, the three states; what is looked up least comes after the stats. */
const phoneFirst: readonly LedgerColumn[] = ['horse', 'care', 'training', 'breeding'];
const phoneLast: readonly LedgerColumn[] = [
  'breed',
  'color',
  'temperament',
  'sex',
  'age',
  'earnings',
];

export const ledgerPhoneColumns: readonly LedgerColumn[] = [
  ...phoneFirst,
  ...ledgerColumns.filter((name) => !phoneFirst.includes(name) && !phoneLast.includes(name)),
  ...phoneLast,
];

/**
 * The Ledger's columns as drawn: heading, width and kind, and their order on a
 * phone. Their order on a computer, full names and sorting are in
 * lib/rosterOrder.ts.
 */
import { ledgerColumns, type LedgerColumn } from '@/lib/rosterOrder';

interface LedgerColumnLook {
  heading: string;
  /**
   * The least it takes, in rem, so columns widen with the player's text. Together
   * with the Horse column's (ledger.css) all 20 fit a 1280 px laptop; on a wider
   * screen every column takes its share of the rest.
   */
  width: number;
  phoneWidth?: number;
  kind: 'words' | 'number' | 'earnings';
}

const stat = (heading: string): LedgerColumnLook => ({
  heading,
  width: 2.35,
  phoneWidth: 2.75,
  kind: 'number',
});

export const ledgerColumnLooks: Record<LedgerColumn, LedgerColumnLook> = {
  horse: { heading: 'Horse', width: 0, kind: 'words' },
  breed: { heading: 'Breed', width: 7, phoneWidth: 7.5, kind: 'words' },
  sex: { heading: 'Sex', width: 3.25, phoneWidth: 4, kind: 'words' },
  age: { heading: 'Age', width: 2.5, phoneWidth: 3, kind: 'number' },
  // Horse and these three fill a 375 px screen, so they need no swipe.
  care: { heading: 'Care', width: 4.5, phoneWidth: 4.5, kind: 'words' },
  training: { heading: 'Training', width: 4.25, phoneWidth: 4.3, kind: 'words' },
  breeding: { heading: 'Breeding', width: 5.5, phoneWidth: 4.8, kind: 'words' },
  color: { heading: 'Color', width: 6.8, phoneWidth: 7.5, kind: 'words' },
  temperament: { heading: 'Temperament', width: 5.7, phoneWidth: 6.5, kind: 'words' },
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
  // Room for eight figures, clear of Focus.
  earnings: { heading: 'Earnings', width: 4.9, phoneWidth: 5.5, kind: 'earnings' },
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

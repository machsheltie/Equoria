/**
 * The Horse Roster's page link, counts and "which filter to remove"
 * (Equoria-1sx3d.5).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { HorseCardData } from '@/lib/api-client';
import {
  changeRosterLink,
  countWithRosterChoice,
  ledgerColumns,
  ledgerFact,
  ledgerSortWords,
  nextLedgerOrder,
  noRosterFilters,
  readRosterLink,
  rosterFilterToRemove,
  sortLedger,
} from '../rosterOrder';
import { readRosterPlace, rosterReturnPath, saveRosterPlace } from '../rosterPlace';

const read = (link: string) => readRosterLink(new URLSearchParams(link));
const horse = (id: number, breed: string, ageYears: number, temperament = 'Calm') =>
  ({
    id,
    name: `Horse ${id}`,
    sex: 'Mare',
    ageYears,
    temperament,
    breed: { id, name: breed },
  }) as unknown as HorseCardData;
const horses = [
  horse(1, 'Arabian', 2),
  horse(2, 'Arabian', 6),
  horse(3, 'Arabian', 7, 'Bold'),
  horse(4, 'Shire', 2),
];

describe('the roster link', () => {
  it('starts the Ledger at Horse, A to Z, and stats and earnings high to low', () => {
    expect(read('').ledgerOrder).toEqual({ column: 'horse', direction: 'ascending' });
    for (const column of ledgerColumns) {
      const words = [
        ...['horse', 'breed', 'sex', 'age', 'care', 'training', 'breeding'],
        ...['color', 'temperament'], // Q-DESK-1021
      ];
      expect(read(`column=${column}`).ledgerOrder).toEqual({
        column,
        direction: words.includes(column) ? 'ascending' : 'descending',
      });
    }
  });

  it('ignores a column, direction, order, barn or mode it does not know', () => {
    const link = 'column=endurance&direction=sideways&order=luck&barn=-3&mode=map&refine=yes';
    expect(read(link)).toEqual(read(''));
  });

  it("reads the player's own barn by its number only", () => {
    expect(read('barn=20').ownBarnId).toBe(20);
    for (const barn of ['0', '020', '2.5', '1e3', 'custom:20', 'mares', '99999999999']) {
      expect(read(`barn=${barn}`).ownBarnId).toBeNull();
    }
  });

  it('keeps names in the link it does not own', () => {
    const next = changeRosterLink(new URLSearchParams('from=yard&barn=mares'), {
      barn: null,
      order: 'oldest',
    });
    expect(next.toString()).toBe('from=yard&order=oldest');
  });
});

describe('counts for the filters', () => {
  it('counts what a choice would leave with the other filters as they are', () => {
    const filters = { ...noRosterFilters, breed: 'Arabian' };
    expect(countWithRosterChoice(horses, filters, 'age', 'under3', [])).toBe(1);
    expect(countWithRosterChoice(horses, filters, 'breed', 'Shire', [])).toBe(1);
    expect(countWithRosterChoice(horses, filters, 'breed', '', [])).toBe(4);
  });

  it('names the filter whose removal brings back the most horses', () => {
    const filters = { ...noRosterFilters, breed: 'Shire', temperament: 'Bold' };
    // Without Shire: Horse 3. Without Bold: Horse 4. The first of equals wins.
    expect(rosterFilterToRemove(horses, filters, [])).toBe('breed');
    expect(rosterFilterToRemove(horses, { ...filters, temperament: 'Calm' }, [])).toBe('breed');
    expect(
      rosterFilterToRemove(horses, { ...noRosterFilters, breed: 'Shire', age: '3to20' }, [])
    ).toBe('breed');
    expect(
      rosterFilterToRemove(horses, { ...noRosterFilters, breed: 'Arabian', age: '21plus' }, [])
    ).toBe('age');
  });

  it('names none when no single removal helps', () => {
    const filters = { ...noRosterFilters, breed: 'Shire', age: '21plus', temperament: 'Bold' };
    expect(rosterFilterToRemove(horses, filters, [])).toBeNull();
    expect(rosterFilterToRemove(horses, noRosterFilters, [])).toBeNull();
  });
});

describe('the saved place', () => {
  beforeEach(() => sessionStorage.clear());

  it('gives the plain roster when there is none, or when it is junk', () => {
    expect(rosterReturnPath()).toBe('/stable');
    for (const junk of ['{', 'null', '3', '{"search":4}']) {
      sessionStorage.setItem('equoria:rosterPlace', junk);
      expect(readRosterPlace()).toBeNull();
      expect(rosterReturnPath()).toBe('/stable');
    }
    sessionStorage.setItem('equoria:rosterPlace', '{"search":"barn=mares","page":-2}');
    expect(readRosterPlace()).toEqual({ search: 'barn=mares', page: 1, scroll: 0 });
  });

  it('gives the last roster address', () => {
    saveRosterPlace({ search: 'barn=mares&refine=open', page: 2, scroll: 640 });
    expect(rosterReturnPath()).toBe('/stable?barn=mares&refine=open');
  });
});

describe('the Ledger order', () => {
  it.each([
    ['horse', 'A–Z', 'Z–A'],
    ['breed', 'A–Z', 'Z–A'],
    ['color', 'A–Z', 'Z–A'],
    ['age', 'youngest first', 'oldest first'],
    ['care', 'needs care first', 'well first'],
    ['training', 'ready first', 'ready last'],
    ['breeding', 'breedable first', 'breedable last'],
    ['speed', 'low to high', 'high to low'],
    ['earnings', 'low to high', 'high to low'],
  ] as const)('says %s in words, both ways', (column, up, down) => {
    const name = column[0].toUpperCase() + column.slice(1);
    expect(ledgerSortWords({ column, direction: 'ascending' })).toBe(`Sorted: ${name}, ${up}`);
    expect(ledgerSortWords({ column, direction: 'descending' })).toBe(`Sorted: ${name}, ${down}`);
  });

  it('turns round when its own heading is pressed, and starts a new one its own way', () => {
    const bySpeed = nextLedgerOrder({ column: 'horse', direction: 'descending' }, 'speed');
    expect(bySpeed).toEqual({ column: 'speed', direction: 'descending' });
    expect(nextLedgerOrder(bySpeed, 'speed')).toEqual({ column: 'speed', direction: 'ascending' });
    expect(nextLedgerOrder(bySpeed, 'color')).toEqual({ column: 'color', direction: 'ascending' });
  });

  it('puts equal and unknown values in name order, both ways, and leaves its list alone', () => {
    const row = (id: number, name: string, speed?: number) =>
      ({ ...horse(id, 'Arabian', 5), name, speed }) as HorseCardData;
    const stable = [
      row(1, 'Willow'),
      row(2, 'Horse 10', 7),
      row(3, 'Horse 2', 7),
      row(4, 'Birch'),
      row(5, 'Zephyr', 9),
    ];
    const none = () => ({ care: null, training: null, breeding: null });
    const ids = (direction: 'ascending' | 'descending') =>
      sortLedger(stable, { column: 'speed', direction }, none).map(({ id }) => id);
    expect(ids('ascending')).toEqual([3, 2, 5, 4, 1]);
    expect(ids('descending')).toEqual([5, 3, 2, 4, 1]);
    expect(stable.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('writes the color as the horse page does, and an empty one as not known', () => {
    const coat = (phenotype: HorseCardData['phenotype']) =>
      ledgerFact({ ...horses[0], phenotype }, 'color');
    expect(coat({ colorName: 'Bay', shade: 'dark' })).toBe('Dark Bay');
    expect(coat({ colorName: 'Smoky Black', shade: 'standard' })).toBe('Smoky Black');
    expect(coat({ colorName: ' ' })).toBeNull();
    expect(coat(null)).toBeNull();
  });
});

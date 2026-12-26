/**
 * The Horse Roster's page link, counts and "which filter to remove"
 * (Equoria-1sx3d.5).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { HorseCardData } from '@/lib/api-client';
import {
  changeRosterLink,
  countWithRosterChoice,
  getHorseCategory,
  horseMatchesRosterSearch,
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

describe('which tab a horse stands under', () => {
  it.each([
    ['Stallion', 2, 'colts'],
    ['Mare', 2, 'fillies'],
    ['Colt', 0, 'colts'],
    ['Filly', 0, 'fillies'],
    ['Colt', 3, 'stallions'], // an adult still under a foal's name
    ['Filly', 20, 'mares'],
    ['Stallion', 20, 'stallions'],
    ['Mare', 21, 'retired'],
    ['Stallion', 21, 'retired'],
  ])('goes by age and sex: %s of %i under %s', (sex, ageYears, tab) => {
    expect(getHorseCategory({ ...horse(1, 'Arabian', ageYears), sex })).toBe(tab);
  });
});

describe('Find a horse (Equoria-t1vz2)', () => {
  const finds = (name: string, search: string) =>
    horseMatchesRosterSearch({ ...horse(1, 'Arabian', 5), name }, search);

  it('takes no notice of capitals, or of spaces round the words', () => {
    expect(finds('Horse 203', '  hOrSe 203  ')).toBe(true);
    expect(finds('Horse 214', '  hOrSe 203  ')).toBe(false);
  });

  it('finds an accent however it was typed, and leaves the name as it is', () => {
    expect(finds('Lune\u0301', 'Lun\u00e9')).toBe(true);
    expect(finds('Lun\u00e9', 'Lune\u0301')).toBe(true);
    expect(finds('Horse 2', 'Lun\u00e9')).toBe(false);
  });

  it('finds the start of a Greek name wherever its sigma stands', () => {
    expect(finds('ΔΙΟΣΚΟΥΡΟΣ', 'ΔΙΟΣ')).toBe(true);
    expect(finds('ΔΙΟΣΚΟΥΡΟΣ', 'διος')).toBe(true);
  });

  it('finds a letter written as two, and keeps different letters apart', () => {
    expect(finds('Straße', 'STRASSE')).toBe(true);
    expect(finds('STRAẞE', 'STRASSE')).toBe(true);
    expect(finds('Isik', 'IK')).toBe(true);
    expect(finds('Işık', 'IK')).toBe(false);
    expect(finds('ϴεσσαλία', 'θεσ')).toBe(true);
  });

  it('answers a very large paste', () => {
    expect(finds('Horse 1', 'x'.repeat(100_000))).toBe(false);
  });

  it('reads punctuation as itself', () => {
    expect(finds('Horse 1', '.*')).toBe(false);
    expect(finds('Horse .*', '.*')).toBe(true);
  });
});

describe('counts for the filters', () => {
  it('counts what a choice would leave with the other filters as they are', () => {
    const filters = { ...noRosterFilters, breed: 'Arabian' };
    expect(countWithRosterChoice(horses, filters, 'age', 'under3', [], Date.now())).toBe(1);
    expect(countWithRosterChoice(horses, filters, 'breed', 'Shire', [], Date.now())).toBe(1);
    expect(countWithRosterChoice(horses, filters, 'breed', '', [], Date.now())).toBe(4);
  });

  it('names the filter whose removal brings back the most horses', () => {
    const filters = { ...noRosterFilters, breed: 'Shire', temperament: 'Bold' };
    // Without Shire: Horse 3. Without Bold: Horse 4. The first of equals wins.
    expect(rosterFilterToRemove(horses, filters, [], Date.now())).toBe('breed');
    expect(rosterFilterToRemove(horses, { ...filters, temperament: 'Calm' }, [], Date.now())).toBe(
      'breed'
    );
    expect(
      rosterFilterToRemove(
        horses,
        { ...noRosterFilters, breed: 'Shire', age: '3to20' },
        [],
        Date.now()
      )
    ).toBe('breed');
    expect(
      rosterFilterToRemove(
        horses,
        { ...noRosterFilters, breed: 'Arabian', age: '21plus' },
        [],
        Date.now()
      )
    ).toBe('age');
  });

  it('names none when no single removal helps', () => {
    const filters = { ...noRosterFilters, breed: 'Shire', age: '21plus', temperament: 'Bold' };
    expect(rosterFilterToRemove(horses, filters, [], Date.now())).toBeNull();
    expect(rosterFilterToRemove(horses, noRosterFilters, [], Date.now())).toBeNull();
  });
});

describe('the saved place', () => {
  beforeEach(() => sessionStorage.clear());

  it('gives the plain roster when there is none, or when it is junk', () => {
    expect(rosterReturnPath()).toBe('/');
    for (const junk of ['{', 'null', '3', '{"search":4}']) {
      sessionStorage.setItem('equoria:rosterPlace', junk);
      expect(readRosterPlace()).toBeNull();
      expect(rosterReturnPath()).toBe('/');
    }
    sessionStorage.setItem('equoria:rosterPlace', '{"search":"barn=mares","page":-2,"scroll":-5}');
    expect(readRosterPlace()).toMatchObject({ search: 'barn=mares', scroll: 0 });
  });

  it('gives the last roster address', () => {
    saveRosterPlace({ search: 'barn=mares&refine=open', scroll: 640 });
    expect(rosterReturnPath()).toBe('/?barn=mares&refine=open');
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

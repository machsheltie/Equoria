/**
 * The gene lists that the migration of white patterns, part three, copies from the game (Equoria-bbxnj). SQL cannot import
 * them, and the migration stops a deploy by them, so each is held here against the game as a whole list.
 * If the game itself changes after that migration has run on the live database: never edit the migration, state the new
 * difference here.
 * Real migration file and real game code; no database and no mocks.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { allelePairKey, lethalCombinations } from '../services/allelePairRules.mjs';
import { coreLoci } from '../services/genotypeGenerationService.mjs';
import { isKnownLegacyPair, legacyLocusKeys } from '../services/legacyColorGenotypeConversion.mjs';
import { isRead, usualSpelling } from './pairsTheGameReads.mjs';

const sql = readFileSync(
  new URL(
    '../../../../packages/database/prisma/migrations/20261229120000_breed_white_patterns_part_three/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const listInSql = name => JSON.parse(sql.split(`"${name}" CONSTANT jsonb :=`)[1].split("'")[1]);
const readable = listInSql('readable');

/** Every name of the SQL in all its capitals, at every gene, with all numbers a variant could have and names of no gene. */
const written = Object.values(readable).flat();
const candidates = [
  ...new Set([
    ...written.flatMap(name => [name, name.toLowerCase(), name.toUpperCase(), name[0].toUpperCase() + name.slice(1)]),
    ...['W', 'SW', 'EDXW', 'nd'].flatMap(prefix => Array.from({ length: 61 }, (_, number) => `${prefix}${number}`)),
    'Mu',
    'zz',
  ]),
];

/** The names the game reads right at a gene: with themselves and, in one order at least, with every name it writes itself. */
const readByGame = locus => {
  const isReadEitherWay = (one, two) => isRead(locus, `${one}/${two}`) || isRead(locus, `${two}/${one}`);
  const known = candidates.filter(name => isKnownLegacyPair(locus, `${name}/${name}`));
  const own = known.filter(name => usualSpelling(locus, `${name}/${name}`) === `${name}/${name}`);
  return known.filter(name => isReadEitherWay(name, name) && own.every(other => isReadEitherWay(name, other)));
};

/** Names the game learned after this migration ran (Equoria-lvdh1); no horse or breed could hold one then. */
const learnedLater = { W_DominantWhite: ['W34'] };

describe('the gene lists in the migration of white patterns, part three', () => {
  it('"alwaysGiven" is every gene that the game gives to all horses', () => {
    expect([...listInSql('alwaysGiven')].sort()).toEqual([...coreLoci].sort());
  });

  it('"neverBorn" is every pair that no horse gets', () => {
    const keysOf = lists =>
      Object.fromEntries(Object.entries(lists).map(([locus, pairs]) => [locus, [...pairs].map(allelePairKey).sort()]));
    expect(keysOf(listInSql('neverBorn'))).toEqual(keysOf(lethalCombinations));
  });

  it('"readable" covers every gene that the game converts', () => {
    expect(Object.keys(readable).sort()).toEqual([...legacyLocusKeys].sort());
  });

  it.each(legacyLocusKeys)('"readable" has exactly the names that the game reads right at %s', locus => {
    expect([...readable[locus], ...(learnedLater[locus] ?? [])].sort()).toEqual(readByGame(locus).sort());
  });

  it('"misreadOrder" is every pair of those names that the game reads in one order only', () => {
    const misread = legacyLocusKeys.flatMap(locus => {
      const names = readByGame(locus);
      return names.flatMap(one =>
        names.filter(two => !isRead(locus, `${one}/${two}`)).map(two => [locus, `${one}/${two}`]),
      );
    });
    expect(misread.sort()).toEqual(Object.entries(listInSql('misreadOrder')).sort());
  });
});

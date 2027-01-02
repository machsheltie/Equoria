/**
 * Modifiers and foals of the breeds in breed color batch 7a (Equoria-r4itc, Equoria-6rvlc, Equoria-efu4n, Equoria-70csq,
 * Equoria-0x7zy) and 7b (Equoria-o6ofc, Equoria-dt6j5, Equoria-0pjm9), rolled through the real generators from the
 * real seed files.
 *
 * Old contract -> new contract:
 *   rabicano: Breton horse 10%, Bosnian Mountain Horse and Boulonnais 5%, Budyonny 4%, Black Forest Horse 3% -> 0
 *   (Q-DESK-760: no pure-breed evidence, and no society rule found that allows it).
 *   Foals are unchanged: Breton roan and Bosnian Mountain Horse chestnut still pass on.
 *   7b, rabicano: Burguete horse and Burmese Horse 5%, Bhutia Horse 4% -> 0 (Q-DESK-760).
 *   7b, Burmese Horse: cream and roan leave the breed (Q-DESK-760). Old contract: two carriers could pass them on. New
 *   contract: their foals have neither.
 *   Equoria-2b6fq, Burguete horse: no new horse is black (Q-DESK-760), but two carriers can still have a black foal.
 *   Equoria-dklvd.2 (Q-DESK-1327): a few new ones are black again, so the color does not come in foals only.
 */
import { describe, it, expect } from '@jest/globals';
import { foalPairs, readBreed, rollMarkings } from './coatStreamSuite.mjs';

describe('breed color batch 7: new horses', () => {
  it.each([
    'Breton horse',
    'Bosnian Mountain Horse',
    'Boulonnais',
    'Budyonny',
    'Black Forest Horse',
    'Burguete horse',
    'Burmese Horse',
    'Bhutia Horse',
  ])('%s: no new horse shows rabicano', breed => {
    const { profile } = readBreed(breed);
    expect(profile.booleanModifiersPrevalence.rabicano).toBe(0);
    expect(rollMarkings(profile, 20263711).get('isRabicano') ?? 0).toBe(0);
  });
});

describe('breed color batch 7: foals', () => {
  it.each([
    ['Breton horse', 'Rn_Roan', 'Rn/rn', ['Rn/Rn', 'Rn/rn', 'rn/rn']],
    ['Bosnian Mountain Horse', 'E_Extension', 'E/e', ['E/E', 'E/e', 'e/e']],
    ['Burguete horse', 'A_Agouti', 'A/a', ['A/A', 'A/a', 'a/a']],
    ['Burmese Horse', 'Cr_Cream', 'n/Cr', ['n/n']],
    ['Burmese Horse', 'Rn_Roan', 'Rn/rn', ['rn/rn']],
  ])('%s: two parents with %s %s can have %j foals', (breed, locus, pair, pairs) => {
    expect(foalPairs(readBreed(breed).profile, locus, pair, 20263712)).toEqual(pairs);
  });
});

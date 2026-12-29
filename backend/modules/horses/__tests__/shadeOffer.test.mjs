/**
 * Which other shades the Premium Shop offers a horse (Equoria-li9s4.4; Q-DESK-1206, Q-DESK-1210,
 * Q-DESK-1221): the rules on breed tables no real breed has. The real breeds are in
 * shadeOffer.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import { shadesOnOffer } from '../services/shadeOffer.mjs';

const namesFor = (colorName, shadeBias, breedName = 'American Saddlebred') =>
  shadesOnOffer({
    phenotype: { colorName, shade: 'standard' },
    breed: { name: breedName, breedGeneticProfile: { shadeBias } },
  }).map(shade => shade.colorName);

describe('shadesOnOffer', () => {
  it('never offers Wild Bay, not even in a breed that lists it as a bay shade', () => {
    const Bay = { wild: 0.9, copper: 0.05, light: 0.05 };
    expect(namesFor('Golden Bay', { Bay })).toEqual(['Copper Bay']);
    expect(namesFor('Wild Bay', { Bay })).toEqual([]);
  });

  it('keeps its own order, whatever the order and size of the weights', () => {
    const Bay = { honey: 0.6, copper: 0.01, blood: 0.3, light: 0.02, dark: 0.03, standard: 0.04 };
    expect(namesFor('Blood Bay', { Bay })).toEqual([
      'Standard Bay',
      'Mahogany Bay',
      'Golden Bay',
      'Copper Bay',
      'Honey Bay',
    ]);
  });

  it('leaves out a shade the breed does not have, and one with a weight of 0', () => {
    expect(namesFor('Golden Bay', { Bay: { light: 0.5, blood: 0.5, copper: 0 } })).toEqual(['Blood Bay']);
  });

  it('offers a name once when two shades share it, and never the one the horse has', () => {
    const Palomino = { standard: 1, classic: 1, light: 1, pale: 1, dark: 1, copper: 1 };
    expect(namesFor('Dark Palomino', { Palomino })).toEqual(['Classic Palomino', 'Light Palomino']);
    expect(namesFor('Classic Palomino', { Palomino })).toEqual(['Light Palomino', 'Dark Palomino']);
  });

  it('offers nothing when the horse has the only shade, or its breed lists no shades', () => {
    expect(namesFor('Golden Bay', { Bay: { light: 1 } })).toEqual([]);
    expect(namesFor('Golden Bay', { Black: { standard: 1 } })).toEqual([]);
    expect(namesFor('Golden Bay', undefined)).toEqual([]);
  });

  it('offers a grey only the greys with a finished picture', () => {
    // The Alter Real has all the greys painted; the Abaga and the Hackney Pony have none.
    expect(namesFor('Steel Grey', {}, 'Alter Real')).toEqual([
      'Dapple Grey',
      'Rose Grey',
      'White Grey',
      'Fleabitten Grey',
      'Light Dapple Grey',
    ]);
    expect(namesFor('Steel Grey', {}, 'Abaga')).toEqual([]);
    expect(namesFor('Steel Grey', {}, 'Hackney Pony')).toEqual([]);
  });

  it('offers a shade only with its picture', () => {
    // The Abaga has no bay pictures.
    expect(namesFor('Golden Bay', { Bay: { light: 1, copper: 1 } }, 'Abaga')).toEqual([]);
  });

  it('offers nothing to a horse without a stored color or a breed', () => {
    const breed = { name: 'Morgan', breedGeneticProfile: { shadeBias: { Bay: { copper: 1 } } } };
    expect(shadesOnOffer({ phenotype: null, breed })).toEqual([]);
    expect(shadesOnOffer({ phenotype: {}, breed })).toEqual([]);
    expect(shadesOnOffer({ phenotype: { colorName: 'Golden Bay' }, breed: null })).toEqual([]);
    expect(shadesOnOffer({ phenotype: { colorName: 'Dapple Grey' }, breed: null })).toEqual([]);
  });
});

/**
 * The breed registry names the Conformation titles itself, because horses cannot import
 * competition (Equoria-2xni0.1). A title renamed in only one place would empty every book.
 */
import { describe, it, expect } from '@jest/globals';

import { titleThresholds } from '../modules/competition/services/conformationShowScoring.mjs';
import {
  conformationTitlesHighestFirst,
  registryChampionTitles,
} from '../modules/horses/services/breedRegistryService.mjs';

describe('the titles in the breed registry (Equoria-2xni0.1)', () => {
  it("are competition's titles in order, and the two highest make a champion of the breed", () => {
    const titles = titleThresholds.toSorted((a, b) => b.points - a.points).map(({ title }) => title);
    expect(conformationTitlesHighestFirst).toEqual(titles);
    expect(registryChampionTitles).toEqual(titles.slice(0, 2));
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).

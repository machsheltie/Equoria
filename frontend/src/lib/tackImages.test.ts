import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tackImages } from './tackImages';

describe('tackImages (Equoria-7p4em)', () => {
  it('points every mapped tack id at a PNG that exists in public/', () => {
    for (const [id, src] of Object.entries(tackImages)) {
      expect(src.startsWith('/images/tack/'), id).toBe(true);
      expect(existsSync(resolve(__dirname, '../../public', src.slice(1))), id).toBe(true);
    }
  });

  it('maps the six approved ids and resolves the hidden racing alias to the same PNG', () => {
    for (const id of [
      'hunter-saddle',
      'cross-country-saddle',
      'racing-saddle',
      'reining-bridle',
      'barrel-racing-bridle',
      'team-penning-bridle',
    ]) {
      expect(tackImages[id]).toBe(`/images/tack/${id}.png`);
    }
    expect(tackImages['racing-exercise-saddle']).toBe(tackImages['racing-saddle']);
  });

  it('maps the approved batch 2 and 3 saddles and resolves the hidden jumping alias to Show Jumping', () => {
    for (const id of [
      'eventing-saddle',
      'show-jumping-saddle',
      'endurance-saddle',
      'gaited-saddle',
      'gymkhana-saddle',
      'polo-saddle',
      'steeplechase-saddle',
      'vaulting-saddle',
    ]) {
      expect(tackImages[id]).toBe(`/images/tack/${id}.png`);
    }
    expect(tackImages['jumping-saddle']).toBe(tackImages['show-jumping-saddle']);
  });
});

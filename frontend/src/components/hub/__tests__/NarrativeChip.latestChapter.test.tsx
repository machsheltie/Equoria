/**
 * deriveLatestChapter + HorseCard NarrativeChip wiring (Equoria-pqzmf, Spec 11.3.12)
 *
 * NarrativeChip + deriveHorseChip were built but dead. This adds
 * deriveLatestChapter — a "latest chapter" one-line story derived from REAL
 * per-horse HorseSummary fields already on the hub (no N+1 queries), with
 * the spec's current / stale(>7d) / none states.
 */

import { describe, it, expect } from 'vitest';
import { deriveLatestChapter } from '../NarrativeChip';

const DAY = 24 * 60 * 60 * 1000;

describe('deriveLatestChapter (pqzmf, Spec 11.3.12)', () => {
  it('returns the "just arrived" none-state for a horse with no recorded events', () => {
    const chip = deriveLatestChapter({}, Date.now());
    expect(chip?.text).toMatch(/just arrived/i);
    expect(chip?.stale).toBe(false);
  });

  // Old contract: an injured horse's chapter was the Bad health sentence.
  // Stacey, 2026-12-23 (Equoria-nzrl2): there is none.
  it('has no chapter for an injured horse', () => {
    expect(deriveLatestChapter({ healthStatus: 'injured' }, Date.now())).toBeNull();
  });

  it('reports an in-foal mare as its latest chapter', () => {
    const now = Date.now();
    const chip = deriveLatestChapter(
      { inFoalSinceDate: new Date(now - 2 * DAY).toISOString() },
      now
    );
    expect(chip?.text).toMatch(/foal/i);
    expect(chip?.stale).toBe(false);
  });

  it('uses the most recent real event timestamp and is NOT stale within 7 days', () => {
    const now = Date.now();
    const chip = deriveLatestChapter({ lastGroomed: new Date(now - 2 * DAY).toISOString() }, now);
    expect(chip?.text).toMatch(/groom/i);
    expect(chip?.stale).toBe(false);
  });

  it('marks an event older than 7 days as stale', () => {
    const now = Date.now();
    const chip = deriveLatestChapter({ lastGroomed: new Date(now - 9 * DAY).toISOString() }, now);
    expect(chip?.stale).toBe(true);
  });

  it('prefers the single most recent of multiple real events', () => {
    const now = Date.now();
    const chip = deriveLatestChapter(
      {
        lastGroomed: new Date(now - 5 * DAY).toISOString(),
        lastFedDate: new Date(now - 1 * DAY).toISOString(),
      },
      now
    );
    // Fed is more recent than groomed → fed is the latest chapter.
    expect(chip?.text).toMatch(/fed/i);
    expect(chip?.stale).toBe(false);
  });

  // Equoria-55bo.5: competition-event chapter from the batched latestEvent.
  describe('competition latestEvent (55bo.5)', () => {
    it('surfaces a 1st-place win as the chapter with active variant', () => {
      const now = Date.now();
      const chip = deriveLatestChapter(
        {
          latestEvent: {
            type: 'competition',
            showName: 'Spring Classic',
            discipline: 'Dressage',
            placement: 1,
            date: new Date(now - 1 * DAY).toISOString(),
          },
        },
        now
      );
      expect(chip?.text).toMatch(/won the dressage show/i);
      expect(chip?.variant).toBe('active');
      expect(chip?.stale).toBe(false);
    });

    it('surfaces a non-first placement', () => {
      const now = Date.now();
      const chip = deriveLatestChapter(
        {
          latestEvent: {
            type: 'competition',
            showName: 'Autumn Cup',
            discipline: 'Show Jumping',
            placement: 2,
            date: new Date(now - 2 * DAY).toISOString(),
          },
        },
        now
      );
      expect(chip?.text).toMatch(/placed 2nd in show jumping/i);
    });

    it('prefers the competition event when it is more recent than the latest care event', () => {
      const now = Date.now();
      const chip = deriveLatestChapter(
        {
          lastFedDate: new Date(now - 4 * DAY).toISOString(),
          latestEvent: {
            type: 'competition',
            showName: 'Recent Show',
            discipline: 'Cross Country',
            placement: 3,
            date: new Date(now - 1 * DAY).toISOString(),
          },
        },
        now
      );
      expect(chip?.text).toMatch(/cross country/i);
      expect(chip?.text).not.toMatch(/fed/i);
    });

    it('prefers a more-recent care event over an older competition event', () => {
      const now = Date.now();
      const chip = deriveLatestChapter(
        {
          lastFedDate: new Date(now - 1 * DAY).toISOString(),
          latestEvent: {
            type: 'competition',
            showName: 'Old Show',
            discipline: 'Dressage',
            placement: 1,
            date: new Date(now - 10 * DAY).toISOString(),
          },
        },
        now
      );
      expect(chip?.text).toMatch(/fed/i);
    });

    it('marks an old competition event stale (neutral) past 7 days', () => {
      const now = Date.now();
      const chip = deriveLatestChapter(
        {
          latestEvent: {
            type: 'competition',
            showName: 'Ancient Show',
            discipline: 'Dressage',
            placement: 1,
            date: new Date(now - 9 * DAY).toISOString(),
          },
        },
        now
      );
      expect(chip?.stale).toBe(true);
      expect(chip?.variant).toBe('neutral');
    });

    it('ignores a null latestEvent and falls back to care narratives', () => {
      const now = Date.now();
      const chip = deriveLatestChapter(
        { lastFedDate: new Date(now - 1 * DAY).toISOString(), latestEvent: null },
        now
      );
      expect(chip?.text).toMatch(/fed/i);
    });
  });
});

/**
 * Equoria-2uqdg — the health chapter reads the real health words (owner ruling
 * 2026-10-23, Equoria-u0jop: Excellent / Very Good / Good / Fair / Bad). The
 * stored vet finding is 'Injured' (capital) and the hub list sends the derived
 * displayedHealth band; the old check matched only the lowercase invented
 * words 'injured' / 'recovering', so the chapter never appeared.
 */
describe('deriveLatestChapter — health words (Equoria-2uqdg)', () => {
  const now = Date.now();
  const fedYesterday = new Date(now - 1 * DAY).toISOString();

  // Stacey, 2026-12-23 (Equoria-nzrl2): a Home card shows the care marks, so it
  // has no story line for a horse in Bad health. Old contract (q28): the chapter
  // was "<name> is in bad health and needs to be vetted[ and fed]."
  it('has no chapter for a horse whose displayed health is Bad', () => {
    const chip = deriveLatestChapter(
      { displayedHealth: 'Bad', healthStatus: 'Excellent', lastFedDate: fedYesterday },
      now
    );
    expect(chip).toBeNull();
  });

  it("reads the stored 'Injured' vet finding as Bad health when no band is sent", () => {
    expect(deriveLatestChapter({ healthStatus: 'Injured' }, now)).toBeNull();
  });

  it('tells no health story for a horse in Fair health or better', () => {
    for (const word of ['Excellent', 'Very Good', 'Good', 'Fair']) {
      const chip = deriveLatestChapter(
        { displayedHealth: word, healthStatus: 'Injured', lastFedDate: fedYesterday },
        now
      );
      expect(chip?.text).toMatch(/fed/i);
    }
  });
});

// Old contract: the end of the training cooldown was told as the training, so a
// rest still running said "Wrapped up training". New (Equoria-k219j): the session
// is 7 days before the cooldown ends (Q-DESK-936), and is told once it has ended.
describe('deriveLatestChapter and training (Equoria-k219j)', () => {
  const now = Date.now();
  const groomed = new Date(now - 30 * DAY).toISOString();

  it('says nothing about training while the cooldown runs', () => {
    const chip = deriveLatestChapter(
      { trainingCooldown: new Date(now + 3 * DAY).toISOString(), lastGroomed: groomed },
      now
    );
    expect(chip?.text).toBe('Freshly groomed');
  });

  it('dates a finished session 7 days before the cooldown ended', () => {
    const chip = deriveLatestChapter(
      {
        trainingCooldown: new Date(now - DAY).toISOString(),
        lastFedDate: new Date(now - 6 * DAY).toISOString(),
      },
      now
    );
    // Trained 8 days ago; fed 6 days ago is the newer story.
    expect(chip?.text).toBe('Last fed');
  });

  it('still tells the session when it is the newest thing known', () => {
    const chip = deriveLatestChapter(
      { trainingCooldown: new Date(now - DAY).toISOString(), lastGroomed: groomed },
      now
    );
    expect(chip?.text).toBe('Wrapped up training');
    expect(chip?.stale).toBe(true);
  });
});

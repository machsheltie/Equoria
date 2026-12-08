/**
 * Equoria-67wi8: the horse page's Tack tab named each worn item by its stored
 * id ("show-halter"), against the owner ruling that players never see a code
 * name (2026-10-23). The horse page read (GET /horses/:id) now sends
 * `tackNames`, each worn item's name from the tack catalogue (or the
 * Leathersmith recipe that made it); the tab shows that name, and an item the
 * server could not name reads as an unnamed piece of its slot, never its id.
 *
 * Real normalizeHorseDetail and real TackTab; the payload is the shape the
 * server sends.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { HorseSummary } from '@/lib/api/types';
import TackTab from '../TackTab';
import { normalizeHorseDetail } from '../normalizeHorseDetail';

/** A horse wearing something in every slot the tab lists. */
const tack = {
  saddle: 'all-purpose-harness',
  bridle: 'crafted-precision-bridle',
  halter: 'show-halter',
  leadRope: 'show-lead-rope',
  saddlePad: 'memory-foam-pad',
  legWraps: 'polo-wraps',
  reins: 'laced-reins',
  girth: 'anatomic-girth',
  breastplate: 'retired-mystery-breastplate',
};

/** What GET /horses/:id sends for it: every id the catalogue knows, named. */
const tackNames = {
  saddle: 'All Purpose Harness',
  bridle: 'Artisan Precision Bridle',
  halter: 'Show Halter',
  leadRope: 'Show Lead Rope',
  saddlePad: 'Memory Foam Saddle Pad',
  legWraps: 'Polo Wraps',
  reins: 'Laced Reins',
  girth: 'Anatomic Girth',
};

function renderTab(payload: Record<string, unknown>) {
  const raw = {
    id: 7,
    name: 'Moonflower',
    breed: { id: 3, name: 'Arabian' },
    age: 5,
    sex: 'Mare',
    dateOfBirth: '2021-01-01T00:00:00.000Z',
    healthStatus: 'Good',
    disciplineScores: {},
    ...payload,
  } as unknown as HorseSummary;
  return render(
    <MemoryRouter>
      <TackTab horse={normalizeHorseDetail(raw)} />
    </MemoryRouter>
  );
}

describe('TackTab names worn tack (Equoria-67wi8)', () => {
  it('shows the authored name in every slot, never a stored id', () => {
    const { container } = renderTab({ tack, tackNames });

    for (const [slot, name] of Object.entries(tackNames)) {
      expect(
        within(screen.getByTestId(`tack-equipped-${slot}`)).getByText(name)
      ).toBeInTheDocument();
    }
    const text = container.textContent ?? '';
    for (const id of Object.values(tack)) {
      expect(text).not.toContain(id);
    }
  });

  it('an item the server could not name reads as an unnamed piece of its slot', () => {
    renderTab({ tack, tackNames });
    const row = screen.getByTestId('tack-equipped-breastplate');
    expect(within(row).getByText('Unnamed breastplate')).toBeInTheDocument();
    expect(row.textContent).not.toContain('retired-mystery-breastplate');
  });

  it('with no names sent at all, no stored id renders', () => {
    const { container } = renderTab({ tack });
    const text = container.textContent ?? '';
    for (const id of Object.values(tack)) {
      expect(text).not.toContain(id);
    }
    expect(
      within(screen.getByTestId('tack-equipped-leadRope')).getByText('Unnamed lead rope')
    ).toBeInTheDocument();
  });
});

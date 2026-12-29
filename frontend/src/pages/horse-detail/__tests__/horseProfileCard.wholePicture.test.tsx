/**
 * HorseProfileCard: the whole horse shows in her picture, on the straw of the
 * painted stall above her stats.
 *
 * Old contract: a portrait beside the name, in a frame that took the picture's own
 * 4:3 shape. New ruling (Stacey, Q-DESK-1233, Q-DESK-1246 and Q-DESK-1250 A): the
 * horse shows once, in the stall under the name, with no box or background.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect } from 'vitest';
import HorseProfileCard from '../HorseProfileCard';

const horse = {
  id: 1,
  name: 'Moonflower',
  breed: 'American Saddlebred',
  imageUrl: '/images/breeds/american_saddlebred/goldenbay.webp',
  age: 5,
  gender: 'Mare',
  healthStatus: 'Excellent',
  stats: { speed: 40, stamina: 40, agility: 40 },
};

describe('HorseProfileCard: the whole horse shows', () => {
  it('stands the uncropped picture in the stall, between the name and the stats', () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <HorseProfileCard
            horse={horse as React.ComponentProps<typeof HorseProfileCard>['horse']}
            sireName={null}
            isEditing={false}
            editName=""
            onStartEdit={() => {}}
            onCancelEdit={() => {}}
            onChangeEditName={() => {}}
            refetch={() => {}}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const picture = screen.getByRole('img', { name: 'Moonflower' });
    expect(picture).toHaveAttribute('src', horse.imageUrl);
    // The horse shows once: no second, boxed portrait beside the name.
    expect(screen.queryByTestId('entity-header-image-wrapper')).not.toBeInTheDocument();
    // Nothing crops the picture or stands behind it but the stall.
    expect(picture).not.toHaveClass('object-cover');
    expect(picture.parentElement).toBe(screen.getByTestId('horse-stall-scene'));
    const comesBefore = (first: Element, second: Element) =>
      Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(comesBefore(screen.getByRole('heading', { name: 'Moonflower' }), picture)).toBe(true);
    expect(comesBefore(picture, screen.getByTestId('horse-quick-stat-speed'))).toBe(true);
  });
});

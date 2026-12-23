/**
 * HorseProfileCard: the whole horse shows in her picture. The paintings are 4:3,
 * and a square frame that fills itself cuts off noses and tails, so the frame
 * takes the picture's own shape: only the width is set, never the height.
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
  it('lets the picture set the height of its frame, so nothing is cropped', () => {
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
    expect(picture).toHaveClass('w-full', 'h-auto');
    expect(picture).not.toHaveClass('object-cover');
    // The picture has no background: the frame gives it a wall (Equoria-6877c).
    expect(picture.parentElement).toHaveClass('horse-picture--standing');
    // A height on the frame, at any screen size, would crop the picture again.
    expect(picture.parentElement?.className).not.toMatch(/(^|[\s:])(h|max-h|size|aspect)-/);
  });
});

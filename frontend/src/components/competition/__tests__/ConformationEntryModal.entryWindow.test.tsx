/**
 * A conformation show that is not taking entries says why in its entry window (Equoria-1g7gc).
 *
 * Real component and React Query hooks; the network boundary is MSW on the
 * real route shapes.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import ConformationEntryModal from '../ConformationEntryModal';

describe('ConformationEntryModal: a show that takes no entries now', () => {
  it.each([
    ['showNotOpenYet', 'This show is not open for entries yet.'],
    ['showUndated', 'This show has no closing date and is not taking entries.'],
  ])('says why when the server refuses the entry: %s', async (code, text) => {
    server.use(
      http.get('*/api/v1/competition/conformation/eligibility/7', () =>
        HttpResponse.json({
          success: true,
          data: {
            horseId: 7,
            horseName: 'Starlight',
            eligible: true,
            errors: [],
            warnings: [],
            ageClass: 'Mature',
            groomAssigned: true,
          },
        })
      ),
      http.get('*/api/v1/grooms/user/:userId', () =>
        HttpResponse.json({
          success: true,
          data: [{ id: 3, name: 'Mara Quill', personality: 'gentle', starLevel: 2 }],
        })
      ),
      http.post('*/api/v1/competition/conformation/enter', () =>
        HttpResponse.json({ success: false, code, message: 'RAW-SERVER-TEXT' }, { status: 409 })
      )
    );
    const user = userEvent.setup();
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={qc}>
        <MockAuthProvider>
          <ConformationEntryModal
            isOpen={true}
            onClose={() => {}}
            show={{ id: 101, name: 'Moonlit Conformation Classic', entryFee: 250 }}
            horse={{ id: 7, name: 'Starlight', sex: 'Mare' }}
          />
        </MockAuthProvider>
      </QueryClientProvider>
    );

    await screen.findByRole('option', { name: /mara quill/i });
    await user.selectOptions(screen.getByTestId('conformation-groom-select'), '3');
    const enter = screen.getByTestId('conformation-entry-submit');
    await waitFor(() => expect(enter).toBeEnabled());
    await user.click(enter);

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });
});

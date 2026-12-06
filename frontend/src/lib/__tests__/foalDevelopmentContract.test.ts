import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { breedingApi } from '@/lib/api-client';
import { server } from '../../test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

describe('getFoalDevelopment', () => {
  it('preserves a null response from the foal endpoint', async () => {
    server.use(
      http.get(`${base}/api/v1/foals/:id/development`, () =>
        HttpResponse.json({ success: true, data: null })
      )
    );

    await expect(breedingApi.getFoalDevelopment(1)).resolves.toBeNull();
  });
});

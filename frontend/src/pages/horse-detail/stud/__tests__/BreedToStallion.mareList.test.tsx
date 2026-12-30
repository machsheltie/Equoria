/**
 * "Breed to <stallion> (<fee>)": the mare list in the hands of real browsers, and terms that
 * change while it is open (Equoria-aqxv4.6). An iPhone's list keeps silent about the mare it
 * sent last; Safari on a Mac can leave a pointerdown out. A mare is never sent under a fee or
 * a mode the player had not seen when the list was opened.
 *
 * Real BreedToStallion, real hooks, real apiClient (CSRF included); MSW only at the HTTP
 * boundary, in the backend's response shapes.
 */

import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { delay, http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import BreedToStallion, { type BreedToStallionProps } from '../BreedToStallion';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const stallion = { id: 99, name: 'Moonrise Sonata', breed: 'Friesian' };
const wren = {
  id: 11,
  name: 'Wren',
  sex: 'Mare',
  ageYears: 5,
  breed: { id: 1, name: 'Friesian' },
  inFoal: false,
  breedingCooldownEndsAt: null,
  pendingStudRequest: null,
  displayedHealth: 'Good',
};

describe('the mare list of BreedToStallion', () => {
  /**
   * A finger on an iPhone's list. WebKit remembers the last choice (HTMLSelectElement,
   * m_lastOnChangeIndex) and gives no change for the same one again. A focus event renews
   * that memory; setting the list from code does not. (On a Mac opening the list renews it too.)
   */
  function iphoneList(list: HTMLSelectElement) {
    let remembered = -1;
    list.addEventListener('focus', () => {
      remembered = list.selectedIndex;
    });
    return (value: string, isOpen = false) => {
      if (!isOpen) {
        fireEvent.pointerDown(list);
        act(() => list.focus());
      }
      const picked = [...list.options].findIndex((option) => option.value === value);
      if (picked === list.selectedIndex) return;
      act(() => {
        list.selectedIndex = picked;
        if (picked === remembered) return;
        remembered = picked;
        list.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };
  }

  /** Every booking and request sent; the first is refused when asked for. */
  function answerStud(refusal?: { status: number; code?: string }) {
    const sent: { path: string; body: unknown }[] = [];
    const answer = async ({ request }: { request: Request }) => {
      sent.push({
        path: new URL(request.url).pathname.replace('/api/v1/studs/99/', ''),
        body: await request.json(),
      });
      // As over a network: the page shows that it waits.
      await delay(30);
      if (refusal && sent.length === 1) {
        const { status, code } = refusal;
        return HttpResponse.json({ success: false, message: 'server words', code }, { status });
      }
      return HttpResponse.json({ success: true, data: { pregnancyStarted: true, requestId: 7 } });
    };
    server.use(
      http.post(`${base}/api/v1/studs/99/bookings`, answer),
      http.post(`${base}/api/v1/studs/99/requests`, answer)
    );
    return sent;
  }

  /** The open mare list of a stallion whose terms the test can change, as a new read does. */
  async function openMares(first: Partial<BreedToStallionProps> = {}) {
    server.use(
      http.get(`${base}/api/v1/horses`, () => HttpResponse.json({ success: true, data: [wren] }))
    );
    let show = (_: Partial<BreedToStallionProps>) => {};
    function Stallion() {
      const [terms, setTerms] = React.useState(first);
      show = setTerms;
      return (
        <BreedToStallion
          stallion={stallion}
          kind="public"
          fee={500}
          ownerName="Alder Hollow"
          {...terms}
        />
      );
    }
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MockAuthProvider userOverrides={{ money: 5000 }}>
          <MemoryRouter>
            <Stallion />
            <button type="button">Elsewhere</button>
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    const list = await screen.findByLabelText<HTMLSelectElement>('Choose one of your mares');
    return {
      list,
      pick: iphoneList(list),
      termsBecome: (terms: Partial<BreedToStallionProps>) => act(() => show(terms)),
    };
  }

  const pause = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

  it.each(['the list', 'nothing'])(
    'aqxv4.6: the only mare is sent again by finger on an iPhone when %s kept the focus',
    async (kept) => {
      const sent = answerStud({ status: 400 });
      const { list, pick } = await openMares();
      pick('11');
      // Some browsers take the focus from the shut list, others leave it there.
      if (kept === 'nothing') {
        await waitFor(() => expect(list).toBeDisabled());
        act(() => {
          const button = screen.getByRole('button', { name: 'Elsewhere' });
          button.focus();
          button.blur();
        });
      }
      await screen.findByRole('alert');
      await waitFor(() => expect(list).toBeEnabled());
      await pause(60);
      expect(sent).toHaveLength(1);
      expect(list).toHaveValue('11');
      expect(list).toHaveFocus();
      pick('11');
      await screen.findByText(/Wren is in foal to Moonrise Sonata/);
      expect(sent).toHaveLength(2);
    }
  );

  /**
   * Safari 27.2 on a Mac, seen on 2026-12-29: its menu can swallow the end of a press, and the
   * next press on the list then comes as a mousedown alone, without a pointerdown.
   */
  const openOnMac = (list: HTMLSelectElement) => {
    fireEvent.mouseDown(list);
    act(() => list.focus());
  };

  it('aqxv4.6: the only mare is sent again when Safari on a Mac opens the list by mousedown alone', async () => {
    const sent = answerStud({ status: 400 });
    const { list, pick } = await openMares();
    pick('11');
    await screen.findByRole('alert');
    await waitFor(() => expect(list).toHaveValue('11'));
    await waitFor(() => expect(list).toBeEnabled());
    openOnMac(list);
    expect(list).toHaveValue('');
    pick('11', true);
    await screen.findByText(/Wren is in foal to Moonrise Sonata/);
    expect(sent).toHaveLength(2);
  });

  it('aqxv4.6: a list opened by mousedown alone agrees to the terms shown then', async () => {
    const sent = answerStud();
    const { list, pick, termsBecome } = await openMares();
    fireEvent.pointerDown(list);
    act(() => list.focus());
    termsBecome({ fee: 700 });
    openOnMac(list);
    pick('11', true);
    await screen.findByText(/Open Wren/);
    expect(sent).toEqual([{ path: 'bookings', body: { damId: 11, expectedStudFee: 700 } }]);
  });

  // The mousedown of a finger or a pencil comes only when it is lifted.
  it.each(['touch', 'pen'])(
    'aqxv4.6: a fee that comes during one %s on the list is not agreed to when it ends',
    async (pointerType) => {
      const sent = answerStud();
      const { list, pick, termsBecome } = await openMares();
      const pressOn = (between = () => {}) => {
        fireEvent.pointerDown(list, { pointerType });
        between();
        fireEvent.mouseDown(list);
        act(() => list.focus());
      };
      pressOn(() => termsBecome({ fee: 700 }));
      pick('11', true);
      expect(await screen.findByRole('alert')).toHaveTextContent(/Nothing was sent.*700 EQ/);
      await pause(60);
      expect(sent).toEqual([]);

      pressOn();
      pick('11', true);
      await screen.findByText(/Open Wren/);
      expect(sent).toEqual([{ path: 'bookings', body: { damId: 11, expectedStudFee: 700 } }]);
    }
  );

  it('aqxv4.6: a mouse after a finger that chose nothing agrees to the terms shown then', async () => {
    const sent = answerStud();
    const { list, pick, termsBecome } = await openMares();
    // Moved on to scroll the page: no mousedown comes.
    fireEvent.pointerDown(list, { pointerType: 'touch' });
    fireEvent.pointerDown(list, { pointerType: 'mouse' });
    termsBecome({ fee: 700 });
    openOnMac(list);
    pick('11', true);
    await screen.findByText(/Open Wren/);
    expect(sent).toEqual([{ path: 'bookings', body: { damId: 11, expectedStudFee: 700 } }]);
  });

  it.each([
    ['private', 'public', 'Sending your request…', 'Your request for Wren is with Alder Hollow.'],
    ['public', 'private', 'Breeding…', /^Wren is in foal to Moonrise Sonata/],
  ] as const)(
    'aqxv4.6: what was sent to a %s stallion is told as that, also when he is %s by then',
    async (first, then, waiting, words) => {
      answerStud();
      const { pick, termsBecome } = await openMares({ kind: first });
      pick('11');
      expect(await screen.findByText(waiting)).toBeInTheDocument();
      termsBecome({ kind: then, fee: 700 });
      expect(screen.getByText(waiting)).toBeInTheDocument();
      expect(await screen.findByText(words)).toBeInTheDocument();
      termsBecome({ kind: first });
      termsBecome({ kind: then, ownerName: 'Clove Creek' });
      expect(screen.getByText(words)).toBeInTheDocument();
    }
  );

  // Firefox sends a mousedown on the chosen line itself, just before the change.
  it('aqxv4.6: the mousedown Firefox sends on the chosen mare agrees to no new fee', async () => {
    const sent = answerStud();
    const { list, pick, termsBecome } = await openMares();
    fireEvent.pointerDown(list);
    fireEvent.mouseDown(list);
    act(() => list.focus());
    termsBecome({ fee: 700 });
    fireEvent.mouseDown(screen.getByRole('option', { name: /Wren/ }));
    pick('11', true);
    expect(await screen.findByRole('alert')).toHaveTextContent(/stud terms changed/);
    await pause(60);
    expect(sent).toEqual([]);
  });

  const termsNow = {
    'a new fee': {
      now: { fee: 700 },
      words: /stud terms changed.*Nothing was sent.*Public Stud at 700 EQ/,
      sends: { path: 'bookings', body: { damId: 11, expectedStudFee: 700 } },
    },
    'Private to Public at the same fee': {
      first: { kind: 'private' as const },
      now: { kind: 'public' as const },
      words: /stud terms changed.*Nothing was sent.*Public Stud at 500 EQ.*at once/,
      sends: { path: 'bookings', body: { damId: 11, expectedStudFee: 500 } },
    },
    'Public to Private at the same fee': {
      now: { kind: 'private' as const },
      words: /stud terms changed.*Nothing was sent.*Private Stud at 500 EQ.*request/,
      sends: { path: 'requests', body: { damId: 11, expectedStudFee: 500 } },
    },
  };

  it.each(Object.entries(termsNow))(
    'aqxv4.6: a choice in a list opened before %s sends nothing, says so, and a fresh one agrees',
    async (_, { now, words, sends, ...rest }) => {
      const sent = answerStud();
      const first = 'first' in rest ? rest.first : {};
      const { list, pick, termsBecome } = await openMares(first);
      fireEvent.pointerDown(list);
      act(() => list.focus());
      termsBecome({ ...first, ...now });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      // Chosen in the list that is still open: no new press on it.
      act(() => {
        list.selectedIndex = 1;
        list.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(await screen.findByRole('alert')).toHaveTextContent(words);
      expect(list).toHaveValue('');
      await pause(60);
      expect(sent).toEqual([]);

      pick('11');
      await screen.findByText(/Open Wren/);
      expect(sent).toEqual([sends]);
    }
  );

  it('aqxv4.6: a mare not sent under changed terms can be chosen again by finger on an iPhone', async () => {
    const sent = answerStud();
    const { list, pick, termsBecome } = await openMares();
    fireEvent.pointerDown(list);
    act(() => list.focus());
    termsBecome({ fee: 700 });
    pick('11', true);
    await screen.findByText(/stud terms changed.*Nothing was sent/);
    await pause(60);
    expect(sent).toEqual([]);

    pick('11');
    await screen.findByText(/Open Wren/);
    expect(sent).toEqual([{ path: 'bookings', body: { damId: 11, expectedStudFee: 700 } }]);
  });

  it('aqxv4.6: Enter on a mare looked at before the terms changed sends nothing either', async () => {
    const sent = answerStud();
    const { list, termsBecome } = await openMares({ kind: 'private' });
    act(() => list.focus());
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.change(list, { target: { value: '11' } });
    termsBecome({ kind: 'public' });
    await pause(600);
    fireEvent.keyDown(list, { key: 'Enter' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/stud terms changed/);
    await pause(60);
    expect(sent).toEqual([]);

    for (const _ of [1, 2]) fireEvent.keyDown(list, { key: 'Enter' });
    await pause(60);
    expect(sent).toEqual([]);
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.change(list, { target: { value: '11' } });
    fireEvent.keyDown(list, { key: 'Enter' });
    await screen.findByText(/Open Wren/);
    expect(sent).toEqual([{ path: 'bookings', body: { damId: 11, expectedStudFee: 500 } }]);
  });

  it('aqxv4.6: a list opened after the terms changed sends at once, with no words before', async () => {
    const sent = answerStud();
    const { pick, termsBecome } = await openMares();
    termsBecome({ fee: 700 });
    pick('11');
    await screen.findByText(/Open Wren/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(sent).toEqual([{ path: 'bookings', body: { damId: 11, expectedStudFee: 700 } }]);
  });

  it('aqxv4.6: an old refusal goes when a later choice is not sent under changed terms', async () => {
    const sent = answerStud({ status: 409, code: 'studFeeChanged' });
    const { list, pick, termsBecome } = await openMares();
    pick('11');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Nothing was charged/);
    fireEvent.pointerDown(list);
    act(() => list.focus());
    termsBecome({ fee: 700 });
    pick('11', true);
    await screen.findByText(/Nothing was sent/);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('aqxv4.6: points to the new fee on the button only once it is there', async () => {
    answerStud({ status: 409, code: 'studFeeChanged' });
    const { pick, termsBecome } = await openMares();
    pick('11');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The stud fee changed. Nothing was charged.'
    );
    expect(screen.queryByText(/The button shows/)).not.toBeInTheDocument();
    termsBecome({ fee: 700 });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The stud fee changed. The button shows the new fee.'
    );
  });
});

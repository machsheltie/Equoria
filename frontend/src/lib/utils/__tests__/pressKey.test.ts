import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The module as a freshly loaded page has it. */
async function loadPage() {
  vi.resetModules();
  return import('../pressKey');
}

const craft = 'craft:basic-halter';

/** From here on the storage takes nothing new; what it holds can still be read. */
function fillStorage() {
  const storage = Object.getPrototypeOf(window.sessionStorage) as Storage;
  return vi.spyOn(storage, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
}

beforeEach(() => window.sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('a kept key belongs to one player (Equoria-lfmj1)', () => {
  it('each player has her own, and settling one leaves the other', async () => {
    const { pressKeyFor, settlePressKey } = await loadPage();
    const adas = pressKeyFor(craft, 'ada');
    const beas = pressKeyFor(craft, 'bea');
    expect(beas).not.toBe(adas);
    settlePressKey(craft, 'bea', beas);
    expect(pressKeyFor(craft, 'ada')).toBe(adas);
    expect(pressKeyFor(craft, 'bea')).not.toBe(beas);
  });

  it('the first player known takes over a key handed out before, and nobody else does', async () => {
    const { pressKeyFor, isPressKeyFromBefore } = await loadPage();
    const early = pressKeyFor(craft);
    expect(isPressKeyFromBefore(craft, 'ada')).toBe(false);
    expect(pressKeyFor(craft, 'ada')).toBe(early);
    expect(pressKeyFor(craft, 'bea')).not.toBe(early);
    expect(pressKeyFor(craft)).not.toBe(early);
  });

  it('a key a page before left without a player is nobody’s', async () => {
    const early = (await loadPage()).pressKeyFor(craft);
    expect((await loadPage()).pressKeyFor(craft, 'ada')).not.toBe(early);
  });
});

describe('a page the browser kept, settling its answer again (Equoria-vnu9z)', () => {
  it('ends only the key it sent, not a newer one of the same button', async () => {
    const before = await loadPage();
    const sent = before.pressKeyFor(craft, 'ada');
    before.settlePressKey(craft, 'ada', sent);
    const after = await loadPage();
    const newer = after.pressKeyFor(craft, 'ada');

    before.settlePressKey(craft, 'ada', sent);
    expect(after.pressKeyFor(craft, 'ada')).toBe(newer);
  });

  it('leaves a newer one too where the storage was full at its own press', async () => {
    const full = fillStorage();
    const before = await loadPage();
    const sent = before.pressKeyFor(craft, 'ada');
    full.mockRestore();
    const after = await loadPage();
    const newer = after.pressKeyFor(craft, 'ada');
    expect(newer).not.toBe(sent);

    before.settlePressKey(craft, 'ada', sent);
    expect(after.pressKeyFor(craft, 'ada')).toBe(newer);
    expect(before.pressKeyFor(craft, 'ada')).toBe(newer);
  });

  // Either press may be the one that was charged, so each page sends its own again.
  it('pressed again, it sends its own key and does not write it over a newer one', async () => {
    const full = fillStorage();
    const before = await loadPage();
    const own = before.pressKeyFor(craft, 'ada');
    full.mockRestore();
    const after = await loadPage();
    const newer = after.pressKeyFor(craft, 'ada');

    expect(newer).not.toBe(own);
    expect(before.pressKeyFor(craft, 'ada')).toBe(own);
    expect(after.pressKeyFor(craft, 'ada')).toBe(newer);
    expect(before.pressKeyFor(craft, 'ada')).toBe(own);

    after.settlePressKey(craft, 'ada', newer);
    expect(before.pressKeyFor(craft, 'ada')).toBe(own);
  });

  it('a stored key stays the one to send when the storage is blocked afterwards', async () => {
    const { pressKeyFor } = await loadPage();
    const key = pressKeyFor(craft, 'ada');
    const storage = Object.getPrototypeOf(window.sessionStorage) as Storage;
    vi.spyOn(storage, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    fillStorage();
    expect(pressKeyFor(craft, 'ada')).toBe(key);
  });

  it('a key a full storage refused stays the one to send while nothing newer is stored', async () => {
    const older = (await loadPage()).pressKeyFor(craft, 'ada');
    const { pressKeyFor } = await loadPage();
    fillStorage();
    const early = pressKeyFor(craft);
    expect(early).not.toBe(older);
    expect(pressKeyFor(craft, 'ada')).toBe(early);
    expect(pressKeyFor(craft, 'ada')).toBe(early);
  });
});

describe('a key kept from before the page was loaded (Equoria-lfmj1)', () => {
  it('is told apart until this page hands it out', async () => {
    const key = (await loadPage()).pressKeyFor(craft, 'ada');
    const { pressKeyFor, isPressKeyFromBefore } = await loadPage();
    expect(isPressKeyFromBefore(craft, 'ada')).toBe(true);
    expect(isPressKeyFromBefore(craft, 'bea')).toBe(false);
    expect(isPressKeyFromBefore('craft:cloth-blanket', 'ada')).toBe(false);
    expect(pressKeyFor(craft, 'ada')).toBe(key);
    expect(isPressKeyFromBefore(craft, 'ada')).toBe(false);
  });

  it('there is none where the browser blocks storage', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    const storage = Object.getPrototypeOf(window.sessionStorage) as Storage;
    vi.spyOn(storage, 'getItem').mockImplementation(blocked);
    vi.spyOn(storage, 'setItem').mockImplementation(blocked);
    vi.spyOn(storage, 'removeItem').mockImplementation(blocked);
    const { pressKeyFor, isPressKeyFromBefore } = await loadPage();
    const key = pressKeyFor(craft, 'ada');
    expect(isPressKeyFromBefore(craft, 'ada')).toBe(false);
    expect(pressKeyFor(craft, 'ada')).toBe(key);
  });
});

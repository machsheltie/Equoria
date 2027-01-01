import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The module as a freshly loaded page has it. */
async function loadPage() {
  vi.resetModules();
  return import('../materialPurchaseKey');
}

beforeEach(() => window.sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the key that names one press of Buy (Equoria-7apqc)', () => {
  it('stays the same until that purchase is settled, then changes', async () => {
    const { purchaseKeyFor, settlePurchaseKey } = await loadPage();
    const key = purchaseKeyFor('leather', 3);
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(purchaseKeyFor('leather', 3)).toBe(key);
    settlePurchaseKey('leather', 3, null, key);
    expect(purchaseKeyFor('leather', 3)).not.toBe(key);
  });

  it('is another one for another material or quantity, and settling one leaves the others', async () => {
    const { purchaseKeyFor, settlePurchaseKey } = await loadPage();
    const keys = [
      purchaseKeyFor('leather', 3),
      purchaseKeyFor('leather', 1),
      purchaseKeyFor('dye', 3),
    ];
    expect(new Set(keys).size).toBe(3);
    settlePurchaseKey('leather', 1, null, keys[1]);
    expect(purchaseKeyFor('leather', 3)).toBe(keys[0]);
    expect(purchaseKeyFor('dye', 3)).toBe(keys[2]);
  });

  it('survives a reload, but another tab has its own', async () => {
    const key = (await loadPage()).purchaseKeyFor('leather', 3);
    expect((await loadPage()).purchaseKeyFor('leather', 3)).toBe(key);
    // A new tab starts with empty session storage.
    window.sessionStorage.clear();
    expect((await loadPage()).purchaseKeyFor('leather', 3)).not.toBe(key);
  });

  it('works for as long as the page is open when the browser blocks storage', async () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    const storage = Object.getPrototypeOf(window.sessionStorage) as Storage;
    vi.spyOn(storage, 'getItem').mockImplementation(blocked);
    vi.spyOn(storage, 'setItem').mockImplementation(blocked);
    vi.spyOn(storage, 'removeItem').mockImplementation(blocked);
    const { purchaseKeyFor, settlePurchaseKey } = await loadPage();
    const key = purchaseKeyFor('leather', 3);
    expect(purchaseKeyFor('leather', 3)).toBe(key);
    settlePurchaseKey('leather', 3, null, key);
    expect(purchaseKeyFor('leather', 3)).not.toBe(key);
  });
});

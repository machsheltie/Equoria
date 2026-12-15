/**
 * Pure request-body security scanner contracts.
 *
 * These tests intentionally import the transport scanners directly. Express
 * wiring is covered by the existing request-security integration suites; this
 * file keeps each scanner's rejection behavior visible without an HTTP
 * harness, logger, or parser seam.
 */

import { describe, expect, it, jest } from '@jest/globals';
import { RequestBodySecurityError, requestBodySecurityErrorMarker } from '../middleware/requestBodySecurity/errors.mjs';
import { scanJsonBody } from '../middleware/requestBodySecurity/jsonScanner.mjs';
import { assertNoPollutingKeys } from '../middleware/requestBodySecurity/walker.mjs';
import { scanQuery } from '../middleware/requestBodySecurity/queryScanner.mjs';
import { detectDuplicateUrlEncodedKeys } from '../middleware/requestBodySecurity/urlEncodedScanner.mjs';

function expectControlledRejection(callback, message) {
  let thrown;
  try {
    callback();
  } catch (error) {
    thrown = error;
  }

  expect(thrown).toBeInstanceOf(RequestBodySecurityError);
  expect(thrown?.[requestBodySecurityErrorMarker]).toBe(true);
  expect(thrown?.statusCode).toBe(400);
  expect(thrown?.message).toBe(message);
}

describe('pure request-body security scanners', () => {
  it('rejects duplicate JSON keys before parsing', () => {
    expectControlledRejection(
      () => scanJsonBody('{"name":"first","name":"second"}'),
      'Invalid request body: duplicate JSON key "name"',
    );
  });

  it('does not expose mutable scanner or query-key internals after a production import', async () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';

    try {
      let scannerModule;
      let walkerModule;
      await jest.isolateModulesAsync(async () => {
        scannerModule = await import('../middleware/requestBodySecurity/jsonScanner.mjs');
        walkerModule = await import('../middleware/requestBodySecurity/walker.mjs');
      });

      process.env.NODE_ENV = 'test';
      const leakedScanner = scannerModule.getJsonScannerForTests();
      if (leakedScanner) {
        leakedScanner.prototype.scan = () => undefined;
      }

      expect(scannerModule.JsonScanner).toBeUndefined();
      expect(leakedScanner).toBeUndefined();
      expect(() => scannerModule.scanJsonBody('{"name":"first","name":"second"}')).toThrow(
        'Invalid request body: duplicate JSON key "name"',
      );
      expect(walkerModule.forbiddenQueryKeys).toBeUndefined();
    } finally {
      process.env.NODE_ENV = originalEnv;
    }
  });

  it('rejects nested pollution keys and depth overflows through the walker', () => {
    expectControlledRejection(
      () => assertNoPollutingKeys(JSON.parse('{"user":{"settings":{"__proto__":{"isAdmin":true}}}}')),
      'Invalid request body: forbidden key "__proto__"',
    );

    let nested = null;
    for (let index = 0; index < 33; index += 1) {
      nested = { value: nested };
    }
    expectControlledRejection(() => assertNoPollutingKeys(nested), 'Invalid request body: nesting too deep');
  });

  it('rejects raw and parsed query pollution through the pure query scanner', () => {
    expectControlledRejection(
      () => scanQuery('__proto__[isAdmin]=1', {}),
      'Invalid request body: forbidden key "__proto__"',
    );
    expectControlledRejection(
      () => scanQuery('safe=1', { constructor: { prototype: { isAdmin: '1' } } }),
      'Invalid request body: forbidden key path "constructor.prototype"',
    );
  });

  it('rejects duplicate URL-encoded keys after decoding', () => {
    expectControlledRejection(
      () => detectDuplicateUrlEncodedKeys('name=first&%6e%61%6d%65=second'),
      'Invalid request body: duplicate urlencoded key "name"',
    );
  });

  it('keeps malformed percent encoding fail-closed for repeated raw keys', () => {
    expectControlledRejection(
      () => detectDuplicateUrlEncodedKeys('bad%ZZ=first&bad%ZZ=second'),
      'Invalid request body: duplicate urlencoded key "bad%ZZ"',
    );
  });
});

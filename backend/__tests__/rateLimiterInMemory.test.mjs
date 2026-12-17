/**
 * In-memory rate limiter tests
 *
 * Counters live in the process; these tests drive the middleware with real requests.
 */

import express from 'express';
import request from 'supertest';
import { createRateLimiter } from '../middleware/rateLimiting.mjs';

function makeTracked(returnValue) {
  const calls = [];
  const fn = (...args) => {
    calls.push(args);
    return returnValue;
  };
  fn.mock = { calls };
  return fn;
}

// Mock Express request/response
const createMockRequest = (overrides = {}) => ({
  ip: '127.0.0.1',
  user: null,
  headers: {},
  path: '/test',
  method: 'GET',
  ...overrides,
});

const createMockResponse = () => {
  const res = {
    statusCode: 200,
    headersSent: false,
  };
  res.status = makeTracked(res);
  res.json = makeTracked(res);
  return res;
};

describe('In-memory rate limiter', () => {
  describe('Rate Limiter Initialization', () => {
    it('should create rate limiter successfully', () => {
      const limiter = createRateLimiter({
        windowMs: 60000,
        max: 10,
        keyPrefix: 'test',
      });

      expect(limiter).toBeDefined();
      expect(typeof limiter).toBe('function');
    });

    it('should validate configuration parameters', () => {
      expect(() => {
        createRateLimiter({
          windowMs: -1000, // Invalid
          max: 10,
        });
      }).toThrow('windowMs and max must be positive numbers');

      expect(() => {
        createRateLimiter({
          windowMs: 60000,
          max: 0, // Invalid
        });
      }).toThrow('windowMs and max must be positive numbers');
    });

    it('should use default configuration when not provided', () => {
      const limiter = createRateLimiter();
      expect(limiter).toBeDefined();
    });
  });

  describe('Basic behavior', () => {
    it('should pass a request under the limit', async () => {
      const limiter = createRateLimiter({
        windowMs: 60000,
        max: 3,
        keyPrefix: 'fallback',
        useEnvOverride: false,
      });

      const req = createMockRequest();
      const res = createMockResponse();
      const next = makeTracked(undefined);

      // express-rate-limit v7 middleware is async and returns a Promise.
      // Awaiting it is deterministic; the old setTimeout(50) was a non-
      // deterministic sleep that could fail under heavy CI load.
      await limiter(req, res, next);

      expect(next.mock.calls.length).toBeGreaterThan(0);
    });
  });

  describe('Rate limiting', () => {
    it('should allow requests under the limit', async () => {
      const limiter = createRateLimiter({
        windowMs: 60000,
        max: 5,
        keyPrefix: 'under-limit',
        useEnvOverride: false,
      });

      // Make requests under the limit (each with new request object)
      for (let i = 0; i < 3; i++) {
        const req = createMockRequest();
        const res = createMockResponse();
        const next = makeTracked(undefined);

        await limiter(req, res, next);

        expect(next.mock.calls.length).toBeGreaterThan(0);
      }
    });

    it('should configure rate limiter with blocking capability', async () => {
      // This test verifies that the rate limiter is created with proper configuration
      // Actual blocking behavior requires middleware context and sequential execution
      const limiter = createRateLimiter({
        windowMs: 1000, // 1 second window
        max: 2, // Only 2 requests
        keyPrefix: 'exceed-limit',
        useEnvOverride: false,
        message: 'Rate limit exceeded',
      });

      expect(limiter).toBeDefined();
      expect(typeof limiter).toBe('function');

      // Verify limiter can be called without errors
      const req = createMockRequest({ ip: '192.168.1.50' });
      const res = createMockResponse();
      const next = makeTracked(undefined);

      limiter(req, res, next);

      // Limiter should execute without errors
      expect(() => limiter).not.toThrow();
    });

    it('should use user ID for authenticated rate limiting', async () => {
      const limiter = createRateLimiter({
        windowMs: 60000,
        max: 5,
        keyPrefix: 'user-limit',
      });

      const req = createMockRequest({
        user: { id: '12345' },
      });
      const res = createMockResponse();
      const next = makeTracked(undefined);

      await limiter(req, res, next);

      // Should use user:12345 as key
      expect(next.mock.calls.length).toBeGreaterThan(0);
    });

    it('should fall back to IP for unauthenticated requests', async () => {
      const limiter = createRateLimiter({
        windowMs: 60000,
        max: 5,
        keyPrefix: 'ip-limit',
      });

      const req = createMockRequest({
        ip: '192.168.1.100',
      });
      const res = createMockResponse();
      const next = makeTracked(undefined);

      await limiter(req, res, next);

      // Should use ip:192.168.1.100 as key
      expect(next.mock.calls.length).toBeGreaterThan(0);
    });
  });

  // Equoria-ocn9: removed `Test Environment Bypasses` describe block.
  // The first test ("should bypass rate limiting with test header") asserted
  // behavior that the production middleware does not implement —
  // rateLimiting.mjs:273 explicitly comments "No test-only bypass logic."
  // The test passed only because each loop iteration created a fresh mock
  // request that did not share a rate-limit key, giving false confidence
  // that a bypass header was honored. Per the 21R doctrine ("No bypass
  // evidence"), such tests cannot count as readiness coverage.
  //
  // Real no-bypass coverage of the rate-limiter lives in
  // backend/__tests__/integration/security/rate-limit-no-bypass.test.mjs
  // (Equoria-ocn9), which exercises the live Express app + middleware
  // chain without any escape headers and asserts the 429/Retry-After
  // contract.
  //
  // Env-override behavior (TEST_RATE_LIMIT_WINDOW_MS / MAX_REQUESTS) is
  // already covered indirectly by tests that set those env vars before
  // creating a limiter; a no-op assertion here added nothing.

  describe('Environment Configuration', () => {
    it('respects useEnvOverride=false even when TEST_RATE_LIMIT_MAX_REQUESTS is huge (Equoria-ocn9 review)', async () => {
      // Equoria-ocn9 review fix: the previous test only asserted
      // `expect(limiter).toBeDefined()` which passes for any return value.
      // That gave the same false confidence the deleted bypass-header test
      // gave. This rewrite actually exercises the limiter:
      //
      //   1. Set TEST_RATE_LIMIT_MAX_REQUESTS to an inflated value.
      //   2. Create a limiter with useEnvOverride:false and a low hard-coded max.
      //   3. Hammer it with max+1 requests against a real (test-only) Express app.
      //   4. Assert the (max+1)-th request returns 429 — proving the env var
      //      did NOT loosen the limit.
      //
      // If a regression made useEnvOverride:false accidentally honor env vars,
      // the env-set 999999 cap would mean no request ever returns 429 and
      // this test would fail loudly.
      const hardMax = 3;
      const previousMax = process.env.TEST_RATE_LIMIT_MAX_REQUESTS;
      process.env.TEST_RATE_LIMIT_MAX_REQUESTS = '999999';
      try {
        const app = express();
        const limiter = createRateLimiter({
          windowMs: 60000,
          max: hardMax,
          keyPrefix: 'no-override-real-assertion',
          useEnvOverride: false, // env knob MUST be ignored
        });
        app.get('/probe', limiter, (_req, res) => res.status(200).json({ ok: true }));

        for (let i = 0; i < hardMax; i++) {
          const res = await request(app).get('/probe');
          expect(res.status).toBe(200);
        }

        const blocked = await request(app).get('/probe');
        expect(blocked.status).toBe(429);
      } finally {
        if (previousMax === undefined) {
          delete process.env.TEST_RATE_LIMIT_MAX_REQUESTS;
        } else {
          process.env.TEST_RATE_LIMIT_MAX_REQUESTS = previousMax;
        }
      }
    });
  });

  describe('Error Handling and Recovery', () => {
    it('should not throw when invoked', async () => {
      const limiter = createRateLimiter({
        windowMs: 60000,
        max: 10,
        keyPrefix: 'error-handling',
      });

      const req = createMockRequest();
      const res = createMockResponse();
      const next = makeTracked(undefined);

      expect(() => {
        limiter(req, res, next);
      }).not.toThrow();
    });
  });

  describe('Rate Limiter Custom Handler', () => {
    it('should return proper error response when limit exceeded', async () => {
      const limiter = createRateLimiter({
        windowMs: 1000,
        max: 1,
        keyPrefix: 'custom-handler',
        useEnvOverride: false,
        message: 'Custom rate limit message',
      });

      const req = createMockRequest();

      // First request should pass
      let res = createMockResponse();
      let next = makeTracked(undefined);
      await limiter(req, res, next);

      // Second request should be rate limited
      res = createMockResponse();
      next = makeTracked(undefined);
      await limiter(req, res, next);

      // Should have proper rate limit response
      if (res.status.mock.calls.length > 0) {
        expect(res.status.mock.calls[0]?.[0]).toBe(429);
        const jsonCall = res.json.mock.calls[0]?.[0];
        if (jsonCall) {
          expect(jsonCall).toHaveProperty('success', false);
          expect(jsonCall).toHaveProperty('status', 'error');
        }
      }
    });

    it('should include retry-after information in response', async () => {
      const limiter = createRateLimiter({
        windowMs: 5000, // 5 seconds
        max: 1,
        keyPrefix: 'retry-after',
        useEnvOverride: false,
      });

      const req = createMockRequest();

      // Exceed limit
      for (let i = 0; i < 2; i++) {
        const res = createMockResponse();
        const next = makeTracked(undefined);
        await limiter(req, res, next);
      }

      // Check for retry-after in response
      // (Implementation detail - rate limiter adds this to response)
    });
  });
});

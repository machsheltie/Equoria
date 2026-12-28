/**
 * A private field stays hidden however its name is spelled (Equoria-8lbew): with characters
 * nobody sees, accents, letters in another width or style, or inside brackets of an address.
 */

import { describe, it, expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { Writable } from 'node:stream';
import { URLSearchParams } from 'node:url';
import request from 'supertest';
import winston from 'winston';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { sanitizeLogData } from '../middleware/auditLog.mjs';
import { errorRequestLogger, maskSensitiveQueryInUrl } from '../middleware/requestLogger.mjs';
import logger from '../utils/logger.mjs';

const secret = 'TestFixture-private-value';

// The mark goes inside the name; the whole class counts, so each kind has one example.
const spellings = [
  ['a grapheme joiner', name => `${name.slice(0, 2)}\u034f${name.slice(2)}`],
  ['a variation selector', name => `${name.slice(0, 2)}\ufe0f${name.slice(2)}`],
  ['a zero-width space', name => `${name.slice(0, 2)}\u200b${name.slice(2)}`],
  ['a Hangul filler', name => `${name.slice(0, 2)}\u3164${name.slice(2)}`],
  ['a half-width Hangul filler', name => `${name.slice(0, 2)}\uffa0${name.slice(2)}`],
  ['a tag character', name => `${name.slice(0, 2)}\u{e0061}${name.slice(2)}`],
  ['a hair space', name => `${name.slice(0, 2)}\u200a${name.slice(2)}`],
  ['a combining accent', name => `${name.slice(0, 2)}\u0301${name.slice(2)}`],
  ['an enclosing circle', name => `${name.slice(0, 2)}\u20dd${name.slice(2)}`],
  ['a letter with an accent built in', name => name.replace('o', 'ó')],
  ['full-width letters', name => name.replace(/[a-z]/g, c => String.fromCharCode(c.charCodeAt(0) + 0xfee0))],
  ['bold mathematical letters', name => name.replace(/[a-z]/g, c => String.fromCodePoint(c.charCodeAt(0) + 0x1d3b9))],
];

const ordinary = {
  stableName: 'Moonlight',
  coatCode: 'E',
  note: 'x',
  horseId: 4,
  displayName: 'Zoë',
  größe: 'L',
  имя: 'Луна',
  馬名: '月光',
  amount: 5,
};

/** What the server log prints for a request that failed. */
function errorLogOf(req) {
  let logged = '';
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logged += chunk;
      done();
    },
  });
  const transport = new winston.transports.Stream({ stream });
  logger.add(transport);
  try {
    errorRequestLogger(
      new Error('fixture'),
      { method: 'POST', originalUrl: '/x', ip: '203.0.113.42', query: {}, params: {}, get: () => undefined, ...req },
      {},
      () => {},
    );
  } finally {
    logger.remove(transport);
  }
  return logged;
}

describe('a private field stays hidden however its name is spelled (Equoria-8lbew)', () => {
  it.each(spellings)('%s', (_label, spell) => {
    for (const name of ['password', 'code', 'token']) {
      const key = spell(name);
      const body = { [key]: secret, nested: [{ [key]: secret }] };
      expect(sanitizeLogData(body)).toEqual({ [key]: '[REDACTED]', nested: [{ [key]: '[REDACTED]' }] });
      expect(errorLogOf({ body })).not.toContain(secret);
      expect(maskSensitiveQueryInUrl(`/a?${encodeURIComponent(key)}=${secret}`)).not.toContain(secret);
    }
  });

  it('a name in the brackets of an address, also deeper than the address is unpacked', async () => {
    for (const key of ['a[code]', 'code[0]', 'code[]', 'a[b][c][d][e][f][code]', 'a[b][c][d][e][f][code][g]']) {
      expect(maskSensitiveQueryInUrl(`/a?${key}=${secret}&note=x`)).toBe(`/a?${key}=[REDACTED]&note=x`);
    }
    expect(JSON.stringify(sanitizeLogData({ a: { '[code]': secret } }))).not.toContain(secret);
    expect(JSON.stringify(sanitizeLogData({ a: { '[code][g]': secret } }))).not.toContain(secret);
  });

  it('a name too long to be a field hides its value', () => {
    const key = `pass${'\u034f'.repeat(500)}word`;
    expect(sanitizeLogData({ [key]: secret })).toEqual({ [key]: '[REDACTED]' });
    expect(errorLogOf({ body: { [key]: secret } })).not.toContain(secret);
  });

  it('reads a huge name without holding up the game', () => {
    const body = { ['\ufdfa'.repeat(3_000_000)]: 'x' };
    const started = performance.now();
    sanitizeLogData(body);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('ordinary names keep their values', () => {
    expect(sanitizeLogData(ordinary)).toEqual(ordinary);
    expect(errorLogOf({ body: ordinary })).not.toContain('[REDACTED]');
    const address = '/a?coatCode=E&filter[name]=Moon&note=x';
    expect(maskSensitiveQueryInUrl(address)).toBe(address);
  });

  it('a refused request keeps no private value in its record', async () => {
    const userAgent = `private-${randomBytes(8).toString('hex')}`;
    const body = Object.fromEntries(spellings.map(([, spell]) => [spell('password'), secret]));
    const query = new URLSearchParams([
      ...spellings.map(([, spell]) => [spell('code'), secret]),
      ['a[b][c][d][e][f][code]', secret],
      ['note', 'kept'],
    ]);
    try {
      await request(app)
        .put(`/api/v1/auth/profile?${query}`)
        .set({ Origin: 'http://localhost:3000', 'User-Agent': userAgent })
        .send({ ...body, nested: [body], stableName: 'Moonlight' })
        .expect(401);
      const deadline = Date.now() + 5000;
      let row = null;
      while (!row && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 50));
        row = await prisma.auditLog.findFirst({ where: { userAgent } });
      }
      expect(row.metadata.body.stableName).toBe('Moonlight');
      expect(row.metadata.query.note).toBe('kept');
      expect(JSON.stringify(row)).not.toContain(secret);
    } finally {
      await prisma.auditLog.deleteMany({ where: { userAgent } });
    }
  });
});

/**
 * Owner ruling q429 — the SigV4 signer that lets Equoria talk to the Railway
 * storage bucket without an SDK.
 *
 * Proven two ways:
 *   1. AWS's published examples: the S3 SigV4 "GET Object" example (bucket
 *      examplebucket, key test.txt, Range bytes=0-9, 2013-05-24) and the
 *      documented signing-key derivation example (20120215 / us-east-1 / iam).
 *   2. An independently written HMAC chain in this file, for a PUT with a
 *      body and a Content-Type as the News upload sends.
 */

import { describe, it, expect } from '@jest/globals';
import { createHash, createHmac } from 'node:crypto';
import {
  amzDateParts,
  deriveSigningKey,
  emptyPayloadHash,
  encodeObjectPath,
  sha256Hex,
  signS3Request,
} from '../services/s3RequestSigner.mjs';

const exampleKeyId = 'AKIAIOSFODNN7EXAMPLE';
const exampleSecret = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';

describe('AWS published SigV4 examples', () => {
  it('reproduces the S3 GET Object example signature', () => {
    const signed = signS3Request({
      method: 'GET',
      host: 'examplebucket.s3.amazonaws.com',
      path: '/test.txt',
      headers: { Range: 'bytes=0-9' },
      payloadHash: emptyPayloadHash,
      region: 'us-east-1',
      accessKeyId: exampleKeyId,
      secretAccessKey: exampleSecret,
      now: new Date('2013-05-24T00:00:00Z'),
    });

    expect(signed.canonicalRequest).toBe(
      [
        'GET',
        '/test.txt',
        '',
        'host:examplebucket.s3.amazonaws.com',
        'range:bytes=0-9',
        'x-amz-content-sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        'x-amz-date:20130524T000000Z',
        '',
        'host;range;x-amz-content-sha256;x-amz-date',
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      ].join('\n'),
    );
    expect(signed.stringToSign).toBe(
      [
        'AWS4-HMAC-SHA256',
        '20130524T000000Z',
        '20130524/us-east-1/s3/aws4_request',
        '7344ae5b7ee6c3e7e6b0fe0640412a37625d1fbfff95c48bbb2dc43964946972',
      ].join('\n'),
    );
    expect(signed.signature).toBe('f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
    expect(signed.headers.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, ' +
        'SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, ' +
        'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
  });

  it('derives the documented example signing key', () => {
    const key = deriveSigningKey('wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', '20120215', 'us-east-1', 'iam');
    expect(key.toString('hex')).toBe('f4780e2d9f65fa895f9c67b32ce1baf0b0d8a43505a000a1a9e090d414db404d');
  });
});

describe('a News upload PUT, against an independent HMAC chain', () => {
  it('signs host, content-type, payload hash and date, and the signature matches', () => {
    const body = Buffer.from('picture bytes');
    const now = new Date('2026-12-01T13:45:07.123Z');
    const signed = signS3Request({
      method: 'PUT',
      host: 'news-bucket.t3.storageapi.dev',
      path: '/news/abc.png',
      headers: { 'Content-Type': '  image/png ' },
      payloadHash: sha256Hex(body),
      region: 'auto',
      accessKeyId: 'testKeyId',
      secretAccessKey: 'testSecret',
      now,
    });

    const bodyHash = createHash('sha256').update(body).digest('hex');
    const canonical = [
      'PUT',
      '/news/abc.png',
      '',
      'content-type:image/png',
      'host:news-bucket.t3.storageapi.dev',
      `x-amz-content-sha256:${bodyHash}`,
      'x-amz-date:20261201T134507Z',
      '',
      'content-type;host;x-amz-content-sha256;x-amz-date',
      bodyHash,
    ].join('\n');
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      '20261201T134507Z',
      '20261201/auto/s3/aws4_request',
      createHash('sha256').update(canonical).digest('hex'),
    ].join('\n');
    const step = (key, data) => createHmac('sha256', key).update(data).digest();
    const signingKey = step(step(step(step('AWS4testSecret', '20261201'), 'auto'), 's3'), 'aws4_request');
    const expected = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

    expect(signed.canonicalRequest).toBe(canonical);
    expect(signed.stringToSign).toBe(stringToSign);
    expect(signed.signature).toBe(expected);
    expect(signed.headers).toMatchObject({
      host: 'news-bucket.t3.storageapi.dev',
      'content-type': 'image/png',
      'x-amz-content-sha256': bodyHash,
      'x-amz-date': '20261201T134507Z',
    });
  });

  it('changes the signature when any signed part changes', () => {
    const base = {
      method: 'GET',
      host: 'b.t3.storageapi.dev',
      path: '/news/a.png',
      payloadHash: emptyPayloadHash,
      region: 'auto',
      accessKeyId: 'k',
      secretAccessKey: 's',
      now: new Date('2026-12-01T00:00:00Z'),
    };
    const reference = signS3Request(base).signature;
    expect(signS3Request({ ...base, path: '/news/b.png' }).signature).not.toBe(reference);
    expect(signS3Request({ ...base, host: 'c.t3.storageapi.dev' }).signature).not.toBe(reference);
    expect(signS3Request({ ...base, secretAccessKey: 't' }).signature).not.toBe(reference);
    expect(signS3Request({ ...base, region: 'us-east-1' }).signature).not.toBe(reference);
  });
});

describe('helpers', () => {
  it('formats the request date and the scope date in UTC', () => {
    expect(amzDateParts(new Date('2026-01-02T03:04:05.678Z'))).toEqual({
      amzDate: '20260102T030405Z',
      dateStamp: '20260102',
    });
  });

  it('encodes object keys segment by segment, keeping the slashes', () => {
    expect(encodeObjectPath('news/abc.png')).toBe('/news/abc.png');
    expect(encodeObjectPath('test$file.text')).toBe('/test%24file.text');
    expect(encodeObjectPath("a b/c(d)*'!~_-.")).toBe('/a%20b/c%28d%29%2A%27%21~_-.');
  });
});

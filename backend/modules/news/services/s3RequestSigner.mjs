/**
 * AWS Signature Version 4 for S3-compatible object storage (owner ruling
 * q429, 2026-12-01): News pictures live in a Railway storage bucket, which
 * speaks the S3 API. No SDK: a request is signed here with node:crypto.
 *
 * Only what the News pictures need is covered: a single PutObject or
 * GetObject on a plain object key, no query string, the payload hash sent in
 * x-amz-content-sha256. Reference: the S3 "Signature Version 4 — Authorization
 * header" documentation (canonical request, string to sign, signing key).
 *
 * Secrets never leave this module except inside the Authorization signature;
 * nothing here logs.
 */

import { createHash, createHmac } from 'node:crypto';

const algorithm = 'AWS4-HMAC-SHA256';

/** @param {string | Buffer} data @returns {string} lowercase hex sha256 */
export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

/** sha256 of an empty body: the payload hash of a GET. */
export const emptyPayloadHash = sha256Hex('');

function hmac(key, data) {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

/**
 * kSigning = HMAC(HMAC(HMAC(HMAC("AWS4" + secret, date), region), service), "aws4_request")
 * @returns {Buffer}
 */
export function deriveSigningKey(secretAccessKey, dateStamp, region, service) {
  const dateKey = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, service);
  return hmac(serviceKey, 'aws4_request');
}

/**
 * URI-encode one path segment the way SigV4 wants it: every byte except
 * A-Z a-z 0-9 - . _ ~ is percent-encoded with upper-case hex.
 */
function encodeSegment(segment) {
  return encodeURIComponent(segment).replace(
    /[!'()*]/g,
    ch => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** '/news/a b.png' → '/news/a%20b.png' (slashes kept). */
export function encodeObjectPath(key) {
  return `/${String(key).replace(/^\/+/, '').split('/').map(encodeSegment).join('/')}`;
}

/** @param {Date} now @returns {{ amzDate: string, dateStamp: string }} */
export function amzDateParts(now) {
  const amzDate = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  return { amzDate, dateStamp: amzDate.slice(0, 8) };
}

function canonicalHeaderValue(value) {
  return String(value).trim().replace(/\s+/g, ' ');
}

/**
 * Sign one S3 request.
 *
 * @param {{
 *   method: string,
 *   host: string,            // the Host header exactly as sent (bucket.endpoint[:port])
 *   path: string,            // already encoded, e.g. from encodeObjectPath()
 *   headers?: Record<string, string>, // extra headers to sign (content-type, range…)
 *   payloadHash: string,
 *   region: string,
 *   accessKeyId: string,
 *   secretAccessKey: string,
 *   now?: Date,
 *   service?: string,
 * }} input
 * @returns {{ headers: Record<string, string>, canonicalRequest: string,
 *             stringToSign: string, signature: string }}
 */
export function signS3Request({
  method,
  host,
  path,
  headers = {},
  payloadHash,
  region,
  accessKeyId,
  secretAccessKey,
  now = new Date(),
  service = 's3',
}) {
  const { amzDate, dateStamp } = amzDateParts(now);
  const toSign = new Map();
  for (const [name, value] of Object.entries(headers)) {
    toSign.set(name.toLowerCase(), canonicalHeaderValue(value));
  }
  toSign.set('host', canonicalHeaderValue(host));
  toSign.set('x-amz-content-sha256', payloadHash);
  toSign.set('x-amz-date', amzDate);

  const names = [...toSign.keys()].sort();
  const canonicalHeaders = names.map(name => `${name}:${toSign.get(name)}\n`).join('');
  const signedHeaders = names.join(';');
  const canonicalRequest = [
    method.toUpperCase(),
    path,
    '', // no query string
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [algorithm, amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signature = createHmac(
    'sha256',
    deriveSigningKey(secretAccessKey, dateStamp, region, service),
  )
    .update(stringToSign, 'utf8')
    .digest('hex');

  const signed = {};
  for (const name of names) {
    signed[name] = toSign.get(name);
  }
  signed.authorization = `${algorithm} Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return { headers: signed, canonicalRequest, stringToSign, signature };
}

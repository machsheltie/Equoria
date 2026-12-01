/**
 * A local stand-in for the Railway storage bucket (owner ruling q429).
 *
 * The bucket is a genuine third-party network boundary with no local sandbox,
 * so tests run a real HTTP server on 127.0.0.1 that speaks just enough of the
 * S3 API (PutObject, GetObject) and CHECKS every request it receives:
 *   - the Host header is virtual-host style: <bucket>.127.0.0.1:<port>;
 *   - x-amz-content-sha256 is the sha256 of the body actually sent;
 *   - the Authorization header has the SigV4 shape and its signature,
 *     recomputed here from the received request with node:crypto alone
 *     (this file never imports Equoria's signer), matches.
 * A request that fails a check is answered 403, like real storage would.
 *
 * misbehave() makes later answers go wrong the way a real network can: send
 * the headers and a little of the body, then reset the connection ('reset')
 * or never finish ('stall'). Each misbehaving answer is listed in `broken`
 * with a `closed` flag set when Equoria (or the network) closes it.
 */

import http from 'node:http';
import { createHash, createHmac } from 'node:crypto';

const sha256 = data => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data, 'utf8').digest();
const authPattern =
  /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request, SignedHeaders=([a-z0-9;-]+), Signature=([0-9a-f]{64})$/;

/**
 * Independently recompute the SigV4 signature of a received request.
 * @returns {{ ok: boolean, reason?: string }}
 */
function verifySignature(req, body, { accessKeyId, secretAccessKey, region }) {
  const auth = authPattern.exec(req.headers.authorization ?? '');
  if (!auth) {
    return { ok: false, reason: 'authorization shape' };
  }
  const [, keyId, dateStamp, scopeRegion, signedHeaders, signature] = auth;
  if (keyId !== accessKeyId || scopeRegion !== region) {
    return { ok: false, reason: 'credential scope' };
  }
  const payloadHash = req.headers['x-amz-content-sha256'];
  if (payloadHash !== sha256(body)) {
    return { ok: false, reason: 'payload hash' };
  }
  const amzDate = req.headers['x-amz-date'] ?? '';
  if (!amzDate.startsWith(dateStamp)) {
    return { ok: false, reason: 'date' };
  }
  const names = signedHeaders.split(';');
  for (const required of ['host', 'x-amz-content-sha256', 'x-amz-date']) {
    if (!names.includes(required)) {
      return { ok: false, reason: `unsigned ${required}` };
    }
  }
  const canonicalHeaders = names
    .map(
      name =>
        `${name}:${String(req.headers[name] ?? '')
          .trim()
          .replace(/\s+/g, ' ')}\n`,
    )
    .join('');
  const canonicalRequest = [
    req.method,
    req.url,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');
  const scope = [dateStamp, region, 's3', 'aws4_request'].join('/');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');
  let key = hmac(`AWS4${secretAccessKey}`, dateStamp);
  key = hmac(key, region);
  key = hmac(key, 's3');
  key = hmac(key, 'aws4_request');
  const expected = createHmac('sha256', key).update(stringToSign, 'utf8').digest('hex');
  return expected === signature ? { ok: true } : { ok: false, reason: 'signature' };
}

/**
 * @param {{ bucket: string, accessKeyId: string, secretAccessKey: string, region: string }} creds
 */
export function startS3BucketStub(creds) {
  const objects = new Map();
  const received = [];
  let forcedStatus = null;
  let misbehaviour = null;
  const broken = [];
  let port = 0;

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const check = verifySignature(req, body, creds);
      const hostOk = req.headers.host === `${creds.bucket}.127.0.0.1:${port}`;
      received.push({
        method: req.method,
        url: req.url,
        headers: req.headers,
        body,
        hostOk,
        signatureOk: check.ok,
        signatureProblem: check.reason,
      });
      if (!hostOk || !check.ok) {
        res.writeHead(403, { 'Content-Type': 'application/xml' });
        res.end('<Error><Code>SignatureDoesNotMatch</Code></Error>');
        return;
      }
      if (misbehaviour) {
        const answer = { closed: false };
        broken.push(answer);
        res.on('close', () => {
          answer.closed = true;
        });
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': 4096 });
        res.write(Buffer.alloc(16));
        if (misbehaviour === 'reset') {
          setImmediate(() => req.socket.destroy());
        }
        return;
      }
      if (forcedStatus) {
        res.writeHead(forcedStatus, { 'Content-Type': 'application/xml' });
        res.end('<Error><Code>InternalError</Code></Error>');
        return;
      }
      const key = req.url.slice(1);
      if (req.method === 'PUT') {
        objects.set(key, { body, contentType: req.headers['content-type'] });
        res.writeHead(200, { ETag: `"${sha256(body).slice(0, 32)}"` });
        res.end();
        return;
      }
      const stored = req.method === 'GET' ? objects.get(key) : undefined;
      if (!stored) {
        res.writeHead(404, { 'Content-Type': 'application/xml' });
        res.end('<Error><Code>NoSuchKey</Code></Error>');
        return;
      }
      res.writeHead(200, {
        'Content-Type': stored.contentType,
        'Content-Length': stored.body.length,
      });
      res.end(stored.body);
    });
  });

  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      resolve({
        endpoint: `http://127.0.0.1:${port}`,
        received,
        objects,
        /** Answer every later (validly signed) request with this status. */
        failWith(status) {
          forcedStatus = status;
        },
        /** 'reset' or 'stall' every later (validly signed) request after its headers. */
        misbehave(mode) {
          misbehaviour = mode;
        },
        broken,
        close: () =>
          new Promise(done => {
            server.close(done);
            server.closeAllConnections();
          }),
      });
    });
  });
}

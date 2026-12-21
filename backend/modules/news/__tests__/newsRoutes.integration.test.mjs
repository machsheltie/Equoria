/**
 * Equoria-wbt8l — the News API through the real Express app and database.
 *
 * Owner rulings 2026-10-23:
 *   - every logged-in player reads News (GET /api/v1/news), newest first, and
 *     sees a post only from its publishAt on;
 *   - staff write at the News Desk (/api/v1/admin/news). The owner (Head
 *     Admin) writes seasonal events, Head Admin letters, updates and contests;
 *     an Admin writes only their own letter ('From Admin <name>'); moderators
 *     and players write nothing;
 *   - tile pictures are uploaded at the desk, through uploadGuard, into a
 *     private Railway storage bucket (owner ruling q429)
 *     and served by Equoria at /api/v1/news/images/<sha256>.<ext>; a tile URL
 *     must be exactly that route.
 *
 * Every staff level goes through HTTP: the /admin router's requireRole('admin')
 * admits the owner through satisfiesRole (Equoria-4tleh), and the desk asks
 * the staff capability policy for each post type.
 *
 * The bucket is a third-party network boundary with no local sandbox: the
 * picture tests point NEWS_BUCKET_ENDPOINT at ./helpers/s3BucketStub.mjs, a
 * local HTTP server that checks each request's host, payload hash and SigV4
 * signature, and keep the real route, auth, CSRF, upload guard and response
 * path.
 *
 * Fixtures are owned by this file and removed id-scoped, fail-loud.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { createHash } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { snapshotEnv, restoreEnv } from '../../../tests/helpers/envSnapshot.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
import { listPublishedNews } from '../services/newsFeedService.mjs';
import { clearNewsImageCache } from '../services/newsImageStorage.mjs';
import { startS3BucketStub } from './helpers/s3BucketStub.mjs';

const ORIGIN = 'http://localhost:3000';
const PREFIX = `TestFixture-wbt8l-${Date.now()}`;
const pngBytes = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('a tiny stand-in picture body'),
]);

const bucketSettings = [
  'NEWS_BUCKET_ENDPOINT',
  'NEWS_BUCKET_NAME',
  'NEWS_BUCKET_REGION',
  'NEWS_BUCKET_ACCESS_KEY_ID',
  'NEWS_BUCKET_SECRET_ACCESS_KEY',
];

/** supertest: keep a binary body as a Buffer. */
function binaryParser(res, done) {
  const chunks = [];
  res.on('data', chunk => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
}

const cleanup = createCleanupTracker();
const postIds = [];
const actors = {};

async function makeActor(label, role) {
  const { user, token } = await createTestUser({
    username: `${PREFIX}-${label}`.slice(0, 40),
    email: `${PREFIX}-${label}@example.com`.toLowerCase(),
    ...(role ? { role } : {}),
  });
  // Equoria-n256i (owner ruling q289): staff hold the emailed check-in on this browser.
  const cookies = [`accessToken=${token}`, ...(role ? [await checkedInDeviceCookie(user.id)] : [])];
  const csrf = await fetchCsrf(app, { extraCookies: cookies });
  return { user, token, csrf, cookies };
}

function get(actor, path) {
  return request(app).get(path).set('Authorization', `Bearer ${actor.token}`).set('Cookie', actor.cookies);
}

function mutate(method, actor, path) {
  const agent = request(app);
  return agent[method](path)
    .set('Authorization', `Bearer ${actor.token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', actor.csrf.cookieHeader)
    .set('X-CSRF-Token', actor.csrf.csrfToken);
}

async function seedPost(data) {
  const row = await prisma.newsItem.create({ data: { body: 'Seeded for a test.', ...data } });
  postIds.push(row.id);
  return row;
}

beforeAll(async () => {
  actors.player = await makeActor('player');
  actors.moderator = await makeActor('mod', 'moderator');
  actors.admin = await makeActor('admin', 'admin');
  actors.otherAdmin = await makeActor('admin2', 'admin');
  actors.owner = await makeActor('owner', 'owner');
}, 120000);

afterAll(async () => {
  cleanup.add(() => prisma.newsItem.deleteMany({ where: { id: { in: postIds } } }), 'news');
  cleanup.add(
    () =>
      prisma.newsItem.deleteMany({
        where: { authorUserId: { in: Object.values(actors).map(a => a.user.id) } },
      }),
    'news by fixture authors',
  );
  cleanup.add(() => cleanupTestData(), 'users');
  await cleanup.run();
}, 120000);

describe('GET /api/v1/news — players read published News', () => {
  it('refuses a visitor who is not logged in', async () => {
    const res = await request(app).get('/api/v1/news');
    expect(res.status).toBe(401);
  });

  it('shows a published post to a player and hides one scheduled for later', async () => {
    const published = await seedPost({
      postType: 'update',
      title: `${PREFIX} published`,
      publishAt: new Date(Date.now() - 60_000),
    });
    const scheduled = await seedPost({
      postType: 'seasonalEvent',
      title: `${PREFIX} scheduled`,
      publishAt: new Date(Date.now() + 7 * 86_400_000),
    });

    const res = await get(actors.player, '/api/v1/news?limit=50');

    expect(res.status).toBe(200);
    const ids = res.body.data.items.map(item => item.id);
    expect(ids).toContain(published.id);
    expect(ids).not.toContain(scheduled.id);
    const item = res.body.data.items.find(i => i.id === published.id);
    expect(item).toMatchObject({ postType: 'update', title: `${PREFIX} published`, tiles: [] });
    expect(item.gameDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.body.data.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('lists under Ahead a published post whose end is still to come', async () => {
    const contest = await seedPost({
      postType: 'contest',
      title: `${PREFIX} contest`,
      publishAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 3 * 86_400_000),
    });

    const res = await get(actors.player, '/api/v1/news');

    expect(res.status).toBe(200);
    const ahead = res.body.data.ahead.find(i => i.id === contest.id);
    expect(ahead).toBeDefined();
    expect(ahead.lastGameDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('pages newest first by cursor, without repeating or skipping an entry', async () => {
    // Entries in 2001: no other data lives there, so these are the only rows
    // before the starting cursor.
    const oldest = await seedPost({
      postType: 'update',
      title: `${PREFIX} p1`,
      publishAt: new Date('2001-03-01T12:00:00Z'),
    });
    const middle = await seedPost({
      postType: 'update',
      title: `${PREFIX} p2`,
      publishAt: new Date('2001-03-02T12:00:00Z'),
    });
    const newest = await seedPost({
      postType: 'update',
      title: `${PREFIX} p3`,
      publishAt: new Date('2001-03-02T12:00:00Z'),
    });
    const start = `${new Date('2001-03-03T00:00:00Z').getTime()}.2147483647`;

    const first = await get(actors.player, `/api/v1/news?before=${start}&limit=2`);
    expect(first.status).toBe(200);
    expect(first.body.data.items.map(i => i.id)).toEqual([newest.id, middle.id]);
    expect(first.body.data.ahead).toBeNull();
    expect(first.body.data.nextCursor).toEqual(expect.any(String));

    const second = await get(actors.player, `/api/v1/news?before=${first.body.data.nextCursor}&limit=2`);
    expect(second.status).toBe(200);
    expect(second.body.data.items.map(i => i.id)).toEqual([oldest.id]);
  });

  it('refuses a malformed cursor', async () => {
    const res = await get(actors.player, '/api/v1/news?before=yesterday');
    expect(res.status).toBe(400);
  });
});

describe('News Desk — who may write', () => {
  it('turns away players and moderators at the desk', async () => {
    expect((await get(actors.player, '/api/v1/admin/news')).status).toBe(403);
    expect((await get(actors.moderator, '/api/v1/admin/news')).status).toBe(403);
    const asPlayer = await mutate('post', actors.player, '/api/v1/admin/news').send({
      postType: 'adminLetter',
      title: 'x',
      body: 'y',
    });
    expect(asPlayer.status).toBe(403);
    const asModerator = await mutate('post', actors.moderator, '/api/v1/admin/news').send({
      postType: 'adminLetter',
      title: 'x',
      body: 'y',
    });
    expect(asModerator.status).toBe(403);
  });

  it("offers an Admin only their own letter, signed with their name and 'Admin'", async () => {
    const desk = await get(actors.admin, '/api/v1/admin/news');
    expect(desk.status).toBe(200);
    expect(desk.body.data.allowedTypes).toEqual(['adminLetter']);

    const res = await mutate('post', actors.admin, '/api/v1/admin/news').send({
      postType: 'adminLetter',
      title: `${PREFIX} a letter`,
      body: 'Hello riders.',
    });
    expect(res.status).toBe(201);
    postIds.push(res.body.data.post.id);
    expect(res.body.data.post).toMatchObject({
      postType: 'adminLetter',
      authorName: actors.admin.user.username,
      authorRoleLabel: 'Admin',
    });
  });

  it.each(['seasonalEvent', 'headAdminLetter', 'update', 'contest'])(
    'refuses an Admin a %s post (the owner’s alone)',
    async postType => {
      const res = await mutate('post', actors.admin, '/api/v1/admin/news').send({
        postType,
        title: `${PREFIX} not allowed`,
        body: 'No.',
        ...(postType === 'seasonalEvent' ? { month: '2099-12' } : {}),
      });
      expect(res.status).toBe(403);
    },
  );

  it('refuses a game-written type and an unknown field', async () => {
    const gameType = await mutate('post', actors.admin, '/api/v1/admin/news').send({
      postType: 'clubNews',
      title: 'x',
      body: 'y',
    });
    expect(gameType.status).toBe(400);
    const extra = await mutate('post', actors.admin, '/api/v1/admin/news').send({
      postType: 'adminLetter',
      title: 'x',
      body: 'y',
      authorName: 'Stacey',
    });
    expect(extra.status).toBe(400);
  });

  it('gives the owner every type: seasonal event, Head Admin letter, update, contest and an admin letter', async () => {
    const desk = await get(actors.owner, '/api/v1/admin/news');
    expect(desk.status).toBe(200);
    expect(desk.body.data.allowedTypes).toEqual([
      'seasonalEvent',
      'headAdminLetter',
      'adminLetter',
      'update',
      'contest',
    ]);
    expect(desk.body.data.signature).toEqual({
      name: actors.owner.user.username,
      roleLabel: 'Head Admin',
    });

    for (const postType of ['headAdminLetter', 'update', 'contest']) {
      const res = await mutate('post', actors.owner, '/api/v1/admin/news').send({
        postType,
        title: `${PREFIX} owner ${postType}`,
        body: 'Welcome.',
      });
      expect(res.status).toBe(201);
      postIds.push(res.body.data.post.id);
      expect(res.body.data.post).toMatchObject({
        postType,
        authorName: actors.owner.user.username,
        authorRoleLabel: 'Head Admin',
        scheduled: false,
      });
    }
  });

  it('lets the owner remove an Admin’s letter, and an Admin not remove the owner’s', async () => {
    const adminLetter = await mutate('post', actors.admin, '/api/v1/admin/news').send({
      postType: 'adminLetter',
      title: `${PREFIX} admin letter`,
      body: 'Hi.',
    });
    const ownerLetter = await mutate('post', actors.owner, '/api/v1/admin/news').send({
      postType: 'headAdminLetter',
      title: `${PREFIX} owner letter`,
      body: 'Hello.',
    });
    postIds.push(adminLetter.body.data.post.id, ownerLetter.body.data.post.id);

    const byAdmin = await mutate('delete', actors.admin, `/api/v1/admin/news/${ownerLetter.body.data.post.id}`);
    expect(byAdmin.status).toBe(403);
    const byOwner = await mutate('delete', actors.owner, `/api/v1/admin/news/${adminLetter.body.data.post.id}`);
    expect(byOwner.status).toBe(200);
  });

  it('lets the owner edit any staff post, an Admin’s letter included, keeping its signature (q27)', async () => {
    const adminLetter = await mutate('post', actors.admin, '/api/v1/admin/news').send({
      postType: 'adminLetter',
      title: `${PREFIX} admin letter to edit`,
      body: 'Before.',
    });
    expect(adminLetter.status).toBe(201);
    const { id } = adminLetter.body.data.post;
    postIds.push(id);

    const edited = await mutate('put', actors.owner, `/api/v1/admin/news/${id}`).send({
      title: `${PREFIX} edited by the owner`,
      body: 'After.',
    });
    expect(edited.status).toBe(200);
    expect(edited.body.data.post).toMatchObject({
      title: `${PREFIX} edited by the owner`,
      body: 'After.',
      authorName: actors.admin.user.username,
    });
  });

  it('lets an Admin edit and remove their own letter, but not another Admin’s or a game entry', async () => {
    const created = await mutate('post', actors.admin, '/api/v1/admin/news').send({
      postType: 'adminLetter',
      title: `${PREFIX} draft`,
      body: 'First words.',
    });
    const { id } = created.body.data.post;
    postIds.push(id);

    const edited = await mutate('put', actors.admin, `/api/v1/admin/news/${id}`).send({
      title: `${PREFIX} final`,
      body: 'Better words.',
    });
    expect(edited.status).toBe(200);
    expect(edited.body.data.post).toMatchObject({ title: `${PREFIX} final`, body: 'Better words.' });

    const byOther = await mutate('put', actors.otherAdmin, `/api/v1/admin/news/${id}`).send({
      title: 'hijack',
      body: 'no',
    });
    expect(byOther.status).toBe(403);

    const gameEntry = await seedPost({
      postType: 'clubNews',
      title: `${PREFIX} polls`,
      sourceKey: `clubNews:electionOpened:${PREFIX}`,
      publishAt: new Date(),
    });
    const removeGame = await mutate('delete', actors.admin, `/api/v1/admin/news/${gameEntry.id}`);
    expect(removeGame.status).toBe(409);

    const removed = await mutate('delete', actors.admin, `/api/v1/admin/news/${id}`);
    expect(removed.status).toBe(200);
    expect(await prisma.newsItem.findUnique({ where: { id } })).toBeNull();
  });
});

describe('Seasonal events publish at the start of the 1st (Eastern)', () => {
  it('schedules the post for 00:00 Eastern on the 1st and shows it from that instant', async () => {
    const res = await mutate('post', actors.owner, '/api/v1/admin/news').send({
      postType: 'seasonalEvent',
      month: '2099-12',
      title: `${PREFIX} Festival Of Lights`,
      body: 'All of December.',
    });
    expect(res.status).toBe(201);
    const { post } = res.body.data;
    postIds.push(post.id);
    // December is on standard time: 00:00 EST is 05:00 UTC.
    expect(post.publishAt).toBe('2099-12-01T05:00:00.000Z');
    expect(post.endsAt).toBe('2100-01-01T05:00:00.000Z');
    expect(post).toMatchObject({ scheduled: true, gameDate: '2099-12-01', month: '2099-12' });

    const players = await get(actors.player, '/api/v1/news?limit=50');
    expect(players.body.data.items.map(i => i.id)).not.toContain(post.id);
    const justBefore = await listPublishedNews({ now: new Date('2099-12-01T04:59:59.999Z') });
    expect(justBefore.items.map(i => i.id)).not.toContain(post.id);
    const atStart = await listPublishedNews({ now: new Date('2099-12-01T05:00:00.000Z') });
    expect(atStart.items[0].id).toBe(post.id);
  });

  it('refuses a month that has already ended', async () => {
    const res = await mutate('post', actors.owner, '/api/v1/admin/news').send({
      postType: 'seasonalEvent',
      month: '2001-01',
      title: 'x',
      body: 'y',
    });
    expect(res.status).toBe(400);
  });
});

describe('News Desk pictures (Railway bucket, owner ruling q429)', () => {
  const creds = {
    bucket: 'news-test',
    region: 'auto',
    accessKeyId: 'integrationKeyId',
    secretAccessKey: 'integrationSecretKey',
  };
  const checksum = createHash('sha256').update(pngBytes).digest('hex');
  const imagePath = `/api/v1/news/images/${checksum}.png`;
  let envSnap;
  let stub;

  beforeEach(() => {
    // Each test starts with nothing kept from an earlier read (pictures read
    // once are cached by name; see newsImageStorage.mjs).
    clearNewsImageCache();
    envSnap = snapshotEnv();
    for (const name of bucketSettings) {
      delete process.env[name];
    }
  });

  afterEach(async () => {
    restoreEnv(envSnap);
    if (stub) {
      await stub.close();
      stub = null;
    }
  });

  function useBucket(endpoint) {
    process.env.NEWS_BUCKET_ENDPOINT = endpoint;
    process.env.NEWS_BUCKET_NAME = creds.bucket;
    process.env.NEWS_BUCKET_REGION = creds.region;
    process.env.NEWS_BUCKET_ACCESS_KEY_ID = creds.accessKeyId;
    process.env.NEWS_BUCKET_SECRET_ACCESS_KEY = creds.secretAccessKey;
  }

  async function startBucket() {
    stub = await startS3BucketStub(creds);
    useBucket(stub.endpoint);
    return stub;
  }

  function upload(actor = actors.admin) {
    return mutate('post', actor, '/api/v1/admin/news/images?filename=tack.png')
      .set('Content-Type', 'image/png')
      .send(pngBytes);
  }

  function getPicture(path) {
    return request(app).get(path).buffer(true).parse(binaryParser);
  }

  it('rejects bytes that are not a picture, whatever the label says', async () => {
    const res = await mutate('post', actors.admin, '/api/v1/admin/news/images?filename=tack.png')
      .set('Content-Type', 'image/png')
      .send(Buffer.from('<script>alert(1)</script>'));
    expect(res.status).toBe(400);
  });

  it('says image storage is not set up when its settings are missing', async () => {
    const res = await upload();
    expect(res.status).toBe(503);
    expect(res.body.message).toMatch(/not set up/i);
  });

  it('turns a moderator away before any picture is read', async () => {
    await startBucket();
    const res = await upload(actors.moderator);
    expect(res.status).toBe(403);
    expect(stub.received).toHaveLength(0);
  });

  it('stores a vetted picture under its checksum with a signed PUT and returns the picture route', async () => {
    await startBucket();

    const res = await upload();

    expect(res.status).toBe(201);
    expect(res.body.data.imageUrl).toBe(imagePath);
    expect(stub.received).toHaveLength(1);
    const [sent] = stub.received;
    expect(sent.method).toBe('PUT');
    expect(sent.url).toBe(`/news/${checksum}.png`);
    expect(sent.headers.host).toBe(`news-test.${stub.endpoint.slice('http://'.length)}`);
    expect(sent.headers['content-type']).toBe('image/png');
    expect(sent.headers['x-amz-content-sha256']).toBe(checksum);
    expect(sent.headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=integrationKeyId\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
    expect(sent.signatureOk).toBe(true);
    expect(sent.body.equals(pngBytes)).toBe(true);
    // The secret is only ever used to sign, never sent.
    expect(JSON.stringify(sent.headers)).not.toContain(creds.secretAccessKey);
  });

  it('answers 502 when the bucket refuses the upload', async () => {
    await startBucket();
    stub.failWith(500);
    const res = await upload();
    expect(res.status).toBe(502);
  });

  it('accepts a tile picture served by the picture route, and refuses any other URL', async () => {
    useBucket('https://t3.storageapi.dev');
    const ours = `/api/v1/news/images/${'a'.repeat(64)}.png`;

    const res = await mutate('post', actors.owner, '/api/v1/admin/news').send({
      postType: 'seasonalEvent',
      month: '2099-11',
      title: `${PREFIX} tiles`,
      body: 'With pictures.',
      tiles: [{ imageUrl: ours, caption: 'Limited Edition Tack' }],
    });
    expect(res.status).toBe(201);
    postIds.push(res.body.data.post.id);
    expect(res.body.data.post.tiles).toEqual([{ imageUrl: ours, caption: 'Limited Edition Tack' }]);

    for (const imageUrl of [
      'https://elsewhere.example.com/cat.png',
      `https://x.storage.example.com/storage/v1/object/public/news-test/news/${'a'.repeat(64)}.png`,
      `https://elsewhere.example.com${ours}`,
    ]) {
      const foreign = await mutate('post', actors.owner, '/api/v1/admin/news').send({
        postType: 'seasonalEvent',
        month: '2099-11',
        title: 'x',
        body: 'y',
        tiles: [{ imageUrl, caption: 'Cat' }],
      });
      expect(foreign.status).toBe(400);
    }
  });

  it('leaves out a stored tile whose picture is not on the picture route, and the post can still be edited', async () => {
    // Codex fix round (q429): rows written before the move to the Railway
    // bucket could hold external storage URLs. Players never get such a URL, and an
    // edit that does not touch the tiles saves without that tile.
    useBucket('https://t3.storageapi.dev');
    const ours = `/api/v1/news/images/${'d'.repeat(64)}.png`;
    const kept = { imageUrl: ours, caption: 'Kept' };
    const post = await seedPost({
      postType: 'seasonalEvent',
      title: `${PREFIX} old pictures`,
      publishAt: new Date(Date.now() - 60_000),
      endsAt: new Date('2099-12-01T05:00:00.000Z'),
      tiles: [
        {
          imageUrl: `https://x.storage.example.com/storage/v1/object/public/news/news/${'e'.repeat(64)}.png`,
          caption: 'Old home',
        },
        kept,
      ],
    });

    const feed = await get(actors.player, '/api/v1/news?limit=50');
    expect(feed.status).toBe(200);
    const shown = feed.body.data.items.find(item => item.id === post.id);
    expect(shown).toBeDefined();
    expect(shown.tiles).toEqual([kept]);

    const edited = await mutate('put', actors.owner, `/api/v1/admin/news/${post.id}`).send({
      title: `${PREFIX} old pictures, edited`,
      body: 'New words.',
      month: '2099-11',
    });
    expect(edited.status).toBe(200);
    expect(edited.body.data.post.tiles).toEqual([kept]);
    const stored = await prisma.newsItem.findUnique({ where: { id: post.id } });
    expect(stored.tiles).toEqual([kept]);
  });

  it('serves an uploaded picture to anyone, with a year-long cache and nosniff', async () => {
    await startBucket();
    expect((await upload()).status).toBe(201);

    const res = await getPicture(imagePath);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(res.body).equals(pngBytes)).toBe(true);
    const read = stub.received[1];
    expect(read).toMatchObject({ method: 'GET', url: `/news/${checksum}.png`, signatureOk: true });
    expect(read.headers['x-amz-content-sha256']).toBe(createHash('sha256').update('').digest('hex'));
  });

  it('serves the picture type from the file name, never the label stored with it', async () => {
    await startBucket();
    stub.objects.set(`news/${checksum}.png`, { body: pngBytes, contentType: 'text/html' });
    const res = await getPicture(imagePath);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
  });

  it('answers 404 for a picture the bucket does not have', async () => {
    await startBucket();
    const res = await request(app).get(`/api/v1/news/images/${'b'.repeat(64)}.webp`);
    expect(res.status).toBe(404);
    expect(stub.received).toHaveLength(1);
    expect(res.headers['cache-control']).not.toMatch(/immutable/);
  });

  it.each([
    ['a short name', 'abc.png'],
    ['an unlisted type', `${'c'.repeat(64)}.svg`],
    ['upper-case hex', `${'C'.repeat(64)}.png`],
    ['an encoded path escape', `..%2F${'c'.repeat(64)}.png`],
  ])('answers 404 for %s without asking the bucket', async (_label, fileName) => {
    await startBucket();
    const res = await request(app).get(`/api/v1/news/images/${fileName}`);
    expect(res.status).toBe(404);
    expect(stub.received).toHaveLength(0);
  });

  it('answers 502 when the bucket fails a read', async () => {
    await startBucket();
    stub.failWith(500);
    const res = await request(app).get(imagePath);
    expect(res.status).toBe(502);
  });

  it('answers 503 when storage is not set up', async () => {
    const res = await request(app).get(imagePath);
    expect(res.status).toBe(503);
  });
});

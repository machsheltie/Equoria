/**
 * Every text a player sends in the community has a length limit and must be text
 * (Equoria-g8g7t). Real HTTP, real database.
 *
 * For each text: accepted at its limit, 400 one character over, 400 (never 500) for a value that
 * is not text or that the database cannot store, and neither the answer nor the log repeats what
 * was refused. A request over its route's size limit answers 413.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { clubVoteFixture } from '../../../__tests__/helpers/clubVoteFixture.mjs';

const origin = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const day = 24 * 60 * 60 * 1000;
/** Part of every refused value, so an answer or a log line that repeats one is caught. */
const marker = 'Zq9RefusedText';
const zeroCharacter = '\u0000';
const halfEmoji = '\ud83d';
const emoji = '\u{1F40E}';

const cleanup = createCleanupTracker();
const written = () => ({ in: [writer.id, reader.id] });
cleanup.add(() => prisma.forumReport.deleteMany({ where: { reporterId: written() } }), 'forumReport');
cleanup.add(() => prisma.forumPost.deleteMany({ where: { authorId: written() } }), 'forumPost');
cleanup.add(() => prisma.forumThread.deleteMany({ where: { authorId: written() } }), 'forumThread');
cleanup.add(() => prisma.directMessage.deleteMany({ where: { senderId: written() } }), 'directMessage');
const fixture = clubVoteFixture('TestFixture-g8g7t', cleanup);

let club;
let election;
let writer;
let reader;
let thread;
let received;
let readersPost;
let session;

beforeAll(async () => {
  let president;
  ({ club, president, reader } = await fixture.makeClub('reader'));
  writer = president;
  election = await fixture.makeVote(club, [], {
    startsAt: new Date(Date.now() - day),
    endsAt: new Date(Date.now() + day),
  });
  thread = await prisma.forumThread.create({
    data: { section: 'general', title: 'TestFixture-g8g7t thread', authorId: writer.id },
  });
  readersPost = await prisma.forumPost.create({
    data: { threadId: thread.id, authorId: reader.id, content: 'TestFixture-g8g7t post' },
  });
  received = await prisma.directMessage.create({
    data: { senderId: reader.id, recipientId: writer.id, subject: 'Hello', content: 'Hello' },
  });
  const token = generateTestToken({ id: writer.id, email: writer.email, role: 'user' });
  session = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
}, 60_000);

afterAll(() => cleanup.run(), 60_000);
afterEach(() => {
  jest.restoreAllMocks();
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

const send = (method, path, body) => {
  const agent = request(app);
  return agent[method](`/api/v1${path}`)
    .set('Origin', origin)
    .set('Cookie', session.cookieHeader)
    .set('X-CSRF-Token', session.csrfToken)
    .send(body);
};
const get = path => request(app).get(`/api/v1${path}`).set('Origin', origin).set('Cookie', session.cookieHeader);

const newThread = body =>
  send('post', '/forum/threads', { section: 'general', title: 'A title', content: 'Words', ...body });
const newMessage = body =>
  send('post', '/messages', { recipientId: reader.id, subject: 'Hello', content: 'Words', ...body });

/**
 * One row for each text: how to send a value for it, and what a stored one reads back as.
 * An id at its limit belongs to nobody, so it is let through to "not found" (`accepted: 404`).
 */
const texts = [
  {
    what: 'thread title',
    max: 200,
    put: title => newThread({ title }),
    stored: res => res.body.data.thread.title,
  },
  {
    what: 'thread text',
    max: 63_206,
    put: content => newThread({ content }),
    stored: res => res.body.data.firstPost.content,
  },
  {
    what: 'thread tag',
    max: 30,
    put: tag => newThread({ tags: ['ok', tag] }),
    stored: res => res.body.data.thread.tags[1],
  },
  {
    what: 'reply',
    max: 63_206,
    put: content => send('post', `/forum/threads/${thread.id}/posts`, { content }),
    stored: res => res.body.data.post.content,
  },
  {
    what: 'message subject',
    max: 200,
    put: subject => newMessage({ subject }),
    stored: res => res.body.data.message.subject,
  },
  {
    what: 'message text',
    max: 20_000,
    put: content => newMessage({ content }),
    stored: res => res.body.data.message.content,
  },
  {
    what: 'message tag',
    max: 30,
    put: tag => newMessage({ tag }),
    stored: res => res.body.data.message.tag,
  },
  { what: 'message recipient', max: 100, put: recipientId => newMessage({ recipientId }), accepted: 404 },
  {
    what: 'election statement',
    max: 500,
    put: async statement => {
      await prisma.clubCandidate.deleteMany({ where: { electionId: election.id } });
      return send('post', `/clubs/elections/${election.id}/nominate`, { statement });
    },
    stored: res => res.body.data.candidate.statement,
  },
  {
    what: "new president's id",
    max: 100,
    put: newPresidentId => send('patch', `/clubs/${club.id}/transfer-leadership`, { newPresidentId }),
    accepted: 404,
  },
];

/** Exactly `length` characters, the marker first. */
const wordsOf = length => marker.padEnd(length, 'x');

function watchLog() {
  const spies = ['info', 'warn', 'error', 'debug'].map(level => jest.spyOn(logger, level));
  return () => spies.flatMap(spy => spy.mock.calls.map(call => JSON.stringify(call))).join('\n');
}

async function expectRefused(answer) {
  const logged = watchLog();
  const res = await answer();
  expect(res.status).toBe(400);
  expect(res.body.success).toBe(false);
  expect(res.text).not.toContain(marker);
  expect(logged()).not.toContain(marker);
  return res;
}

describe.each(texts)('$what: at most $max characters', ({ max, put, stored, accepted = 201 }) => {
  it('is taken at its limit', async () => {
    const text = 'x'.repeat(max);
    const res = await put(text);
    expect(res.status).toBe(accepted);
    if (stored) {
      expect(stored(res)).toBe(text);
    }
  });

  it('is refused one character over', async () => {
    await expectRefused(() => put(wordsOf(max + 1)));
  });

  it.each([
    ['a number', 7],
    ['a list', [marker]],
    ['an object', { text: marker }],
    ['nothing', null],
    ['a zero character', `${marker}${zeroCharacter}`],
    ['half an emoji', `${marker}${halfEmoji}`],
    ['invisible characters past the limit', `${marker}${'\uFE0F'.repeat(max)}`],
  ])('is refused as %s', async (_what, value) => {
    await expectRefused(() => put(value));
  });
});

describe('what a text may still be', () => {
  it('a longest message, all in emoji, sends and is saved whole', async () => {
    const subject = emoji.repeat(200);
    const content = emoji.repeat(20_000);
    const res = await newMessage({ subject, content });
    expect(res.status).toBe(201);
    const saved = await prisma.directMessage.findUnique({ where: { id: res.body.data.message.id } });
    expect(saved).toMatchObject({ subject, content });
  });

  // An emoji with the style mark is one character and seven bytes: the widest text there is.
  it.each([
    ['message', 20_000, content => newMessage({ content }), 'directMessage', body => body.message.id],
    ['thread', 63_206, content => newThread({ content }), 'forumPost', body => body.firstPost.id],
    [
      'reply',
      63_206,
      content => send('post', `/forum/threads/${thread.id}/posts`, { content }),
      'forumPost',
      body => body.post.id,
    ],
  ])(
    'a longest %s in styled emoji is saved whole, and one more is refused (Equoria-55eo6)',
    async (_what, max, put, table, idOf) => {
      const styled = '\u{1F3F7}\uFE0F';
      const content = styled.repeat(max);
      const res = await put(content);
      expect(res.status).toBe(201);
      const saved = await prisma[table].findUnique({ where: { id: idOf(res.body.data) } });
      expect(saved.content === content).toBe(true);

      const over = await put(styled.repeat(max + 1));
      expect([over.status, over.body.code]).toEqual([400, 'textTooLong']);
    },
  );

  it.each([
    ['empty', { statement: '' }],
    ['left out', {}],
  ])('an election statement may be %s', async (_what, body) => {
    await prisma.clubCandidate.deleteMany({ where: { electionId: election.id } });
    const res = await send('post', `/clubs/elections/${election.id}/nominate`, body);
    expect(res.status).toBe(201);
    expect(res.body.data.candidate.statement).toBe('');
  });

  it('a refused statement is named as its text, not as a closed election', async () => {
    const res = await send('post', `/clubs/elections/${election.id}/nominate`, {
      statement: wordsOf(501),
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('textNotAccepted');
  });
});

describe('thread tags: at most 5', () => {
  it('takes five, and saves them trimmed', async () => {
    const res = await newThread({ tags: [' a ', 'b', 'c', 'd', 'e'] });
    expect(res.status).toBe(201);
    expect(res.body.data.thread.tags).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it.each([
    ['six tags', [marker, 'b', 'c', 'd', 'e', 'f']],
    ['an empty tag', [marker, '']],
    ['a tag of spaces', [marker, '   ']],
    ['a list inside the list', [[marker]]],
    ['words instead of a list', marker],
    ['an object whose key is the text', { [marker]: 5 }],
  ])('refuses %s', async (_what, tags) => {
    const res = await expectRefused(() => newThread({ tags }));
    expect(res.body.errors).toHaveLength(1);
  });
});

describe('choices that must be one word', () => {
  it('refuses a thread section sent as a list', async () => {
    await expectRefused(() => newThread({ section: ['general'] }));
  });

  it('refuses a club type sent twice', async () => {
    expect((await get('/clubs?type=breed&type=breed')).status).toBe(400);
  });
});

describe('the club list category', () => {
  it('is taken at 50 characters, and an empty one still means every club', async () => {
    expect((await get(`/clubs?category=${'c'.repeat(50)}`)).status).toBe(200);
    const all = await get('/clubs?category=');
    expect(all.status).toBe(200);
    expect(all.body.data.clubs.map(c => c.id)).toContain(club.id);
  });

  it.each([
    ['51 characters', `category=${wordsOf(51)}`],
    ['two values', `category=${marker}&category=b`],
    ['an object', `category[a]=${marker}`],
    ['a zero character', `category=${marker}%00`],
  ])('is refused with %s', async (_what, query) => {
    const logged = watchLog();
    const res = await get(`/clubs?${query}`);
    expect(res.status).toBe(400);
    expect(res.text).not.toContain(marker);
    expect(logged()).not.toContain(marker);
  });

  it.each([
    ['with a slash after the address', '/clubs/'],
    ['with a doubled slash before it', '//clubs'],
  ])('is not written to the log %s', async (_what, address) => {
    const logged = watchLog();
    const res = await get(`${address}?type=breed&category=${wordsOf(51)}`);
    expect(res.status).toBe(400);
    const lines = logged();
    expect(lines).not.toContain(marker);
    expect(lines).toContain('type=breed');
  });
});

describe('a refused message says why, by its code', () => {
  it('names a subject or message that could not be used', async () => {
    const res = await newMessage({ content: `${marker}${zeroCharacter}` });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('textNotAccepted');
  });

  it('names a message written to oneself', async () => {
    const res = await newMessage({ recipientId: writer.id });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('messageToSelf');
  });
});

describe('the note on a report', () => {
  it.each([
    ['a zero character', zeroCharacter],
    ['half an emoji', halfEmoji],
  ])('is refused with %s, for a post and for a message', async (_what, bad) => {
    const body = { reason: 'other', note: `${marker}${bad}` };
    await expectRefused(() => send('post', `/forum/posts/${readersPost.id}/report`, body));
    await expectRefused(() => send('post', `/messages/${received.id}/report`, body));
  });
});

describe("a community request over its route's size limit", () => {
  const kilobytes = count => 'x'.repeat(count * 1024);

  it('answers 413 on the board, messages and clubs', async () => {
    const answers = [
      await newThread({ content: kilobytes(512) }),
      await newMessage({ content: kilobytes(256) }),
      await send('post', `/clubs/elections/${election.id}/nominate`, { statement: kilobytes(64) }),
    ];
    expect(answers.map(res => res.status)).toEqual([413, 413, 413]);
  });
});

describe('text saved before the limits', () => {
  it('still shows whole when it is longer than its limit', async () => {
    const long = 'o'.repeat(700);
    const oldThread = await prisma.forumThread.create({
      data: { section: 'general', title: long, authorId: writer.id, tags: [long, 'b', 'c', 'd', 'e', 'f'] },
    });
    const oldMessage = await prisma.directMessage.create({
      data: { senderId: reader.id, recipientId: writer.id, subject: long, content: 'Words', tag: long },
    });
    await prisma.clubCandidate.deleteMany({ where: { electionId: election.id } });
    await prisma.clubCandidate.create({
      data: { electionId: election.id, userId: reader.id, statement: long },
    });

    const shownThread = await get(`/forum/threads/${oldThread.id}`);
    const shownMessage = await get(`/messages/${oldMessage.id}`);
    const shownVote = await get(`/clubs/elections/${election.id}/results`);

    expect(shownThread.body.data.thread).toMatchObject({
      title: long,
      tags: [long, 'b', 'c', 'd', 'e', 'f'],
    });
    expect(shownMessage.body.data.message).toMatchObject({ subject: long, tag: long });
    expect(shownVote.body.data.candidates.map(c => c.statement)).toEqual([long]);
  });
});

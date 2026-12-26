/**
 * profileBioTyped.integration.test.mjs (Equoria-usyx5)
 *
 * A bio is counted by what the player typed, reads back exactly, and is never cut. It is still
 * stored with its special characters escaped, and bios stored that way before read correctly. Text
 * that looks like code is only text: it is taken, stored escaped, and given back as JSON.
 *
 * Real HTTP, real DB, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';

const origin = 'http://localhost:3000';

describe('INTEGRATION: a bio is what the player typed (Equoria-usyx5)', () => {
  let csrf;
  let user;
  let token;

  beforeAll(async () => {
    csrf = await fetchCsrf(app);
    const ts = Date.now();
    const created = await createTestUser({
      username: `biotyped_${ts}`,
      email: `biotyped_${ts}@test.com`,
    });
    user = created.user;
    token = created.token;
  }, 120000);

  afterAll(async () => {
    await cleanupTestData();
  }, 120000);

  const save = bio => saveProfile({ bio });

  const saveProfile = body =>
    request(app)
      .put('/api/v1/auth/profile')
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const get = path => request(app).get(path).set('Origin', origin).set('Authorization', `Bearer ${token}`);

  const storedBio = async () => {
    const row = await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } });
    return row.settings.bio;
  };

  /** The bio as the account holder and as another player read it. */
  async function readBack() {
    const own = await get('/api/v1/auth/profile');
    const shown = await get(`/api/v1/users/public/${user.username}`);
    expect(own.status).toBe(200);
    expect(shown.status).toBe(200);
    expect(shown.headers['content-type']).toMatch(/application\/json/);
    return [own.body.data.user.bio, shown.body.data.player.bio];
  }

  /** A bio stored the way the server stored one before this change: escaped, with no mark. */
  async function storeAsBefore(bio) {
    const row = await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } });
    const { bioForm: _dropped, ...settings } = row.settings ?? {};
    await prisma.user.update({ where: { id: user.id }, data: { settings: { ...settings, bio } } });
  }

  async function expectSavedExactly(bio) {
    const res = await save(bio);
    expect(res.status).toBe(200);
    expect(res.body.data.user.bio).toBe(bio);
    expect(await readBack()).toEqual([bio, bio]);
  }

  it('saves 500 characters with apostrophes and other special characters, and reads them back', async () => {
    const start = 'Stacey\'s "barn" & <3 / \\ ` ';
    const bio = start + "'".repeat(500 - start.length);
    expect(bio).toHaveLength(500);
    await expectSavedExactly(bio);
    // Saving what was read back changes nothing.
    await expectSavedExactly(bio);
  });

  it('refuses 501 characters in clear words and keeps the stored bio', async () => {
    await expectSavedExactly('Kept');
    const res = await save(`'${'a'.repeat(500)}`);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Bio must be 500 characters or less');
    expect(await readBack()).toEqual(['Kept', 'Kept']);
  });

  it('counts an emoji as one character and never cuts it', async () => {
    await expectSavedExactly('🐎'.repeat(500));
    // Three units each: 1,500 units, past the 1,000 where the old cleaner cut.
    await expectSavedExactly('🏷️'.repeat(500));
    expect((await save('🐎'.repeat(501))).status).toBe(400);
  });

  it('removes nothing that merely looks like code', async () => {
    await expectSavedExactly('Season = spring. My data: 3 mares. a < b > c <- here');
  });

  it('still stores the special characters escaped', async () => {
    await expectSavedExactly('5 < 6 & "quoted" \'single\'');
    const stored = await storedBio();
    expect(stored).not.toMatch(/[<>"']/);
    expect(stored).toBe('5 &lt; 6 &amp; &quot;quoted&quot; &#x27;single&#x27;');
  });

  it.each([
    'mares<geldings',
    'a<b',
    'I <love> horses',
    'javascript: my hobby',
    '<script>alert("x")</script>Normal bio text',
    '<img src=x onerror=alert(1)>',
    '<div onclick="alert(1)">Horse enthusiast</div>',
    'read this </textarea>',
    'JavaScript:alert(document.cookie)',
  ])('takes text that looks like code as the text it is, and stores no markup: %s', async typed => {
    await expectSavedExactly(typed);
    expect(await storedBio()).not.toMatch(/[<>"']/);
  });

  it('an old bio holding a tag does not block changing the username or the stable name', async () => {
    await storeAsBefore('&lt;b&gt;Hi&lt;&#x2F;b&gt;');
    const bio = '<b>Hi</b>';
    expect(await readBack()).toEqual([bio, bio]);

    // The profile page sends the bio with every save.
    const username = `biorenamed_${Date.now()}`;
    const res = await saveProfile({ username, stableName: 'Willow Barn', bio });
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ username, stableName: 'Willow Barn', bio });
    user.username = username;
    expect(await readBack()).toEqual([bio, bio]);
  });

  it('reads a bio stored escaped before this change', async () => {
    await storeAsBefore('Stacey&#x27;s &amp; Co &lt;3 &#x2F; &quot;hi&quot;');
    const typed = 'Stacey\'s & Co <3 / "hi"';
    expect(await readBack()).toEqual([typed, typed]);
  });

  it('reads a bio that was escaped again on every later save before this change', async () => {
    await storeAsBefore('Stacey&amp;amp;#x27;s barn');
    expect(await readBack()).toEqual(["Stacey's barn", "Stacey's barn"]);
  });

  it('keeps an escape code the player types now as typed', async () => {
    await expectSavedExactly('Write &amp; or &#x27; in HTML');
  });
});

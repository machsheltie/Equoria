/**
 * The name a mail greets its player by (Equoria-h67fe).
 *
 * The account row holds the name with its special characters escaped. The plain-text mail greets
 * the player as they typed it, and the HTML mail shows the same words with no live markup, however
 * the row was stored.
 *
 * The real email service on its production path; only the outbound SMTP transport (a third-party
 * network boundary) is replaced, so nothing leaves the machine.
 */

import { jest, describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';

const sendMailMock = jest.fn();
const createTransportMock = jest.fn();

jest.unstable_mockModule('nodemailer', () => ({
  default: { createTransport: createTransportMock },
}));

const originalEnv = { ...process.env };
let mail;

beforeAll(async () => {
  mail = await import('../utils/emailService.mjs');
});

beforeEach(() => {
  sendMailMock.mockResolvedValue({ messageId: 'typed-names' });
  createTransportMock.mockImplementation(() => ({ sendMail: sendMailMock }));
  process.env = {
    ...originalEnv,
    NODE_ENV: 'production',
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '587',
    SMTP_USER: 'u',
    SMTP_PASS: 'p',
  };
  delete process.env.GMAIL_CLIENT_ID;
  delete process.env.GMAIL_CLIENT_SECRET;
  delete process.env.GMAIL_REFRESH_TOKEN;
  mail._resetTransporter();
});

afterAll(() => {
  process.env = originalEnv;
  mail._resetTransporter();
});

const to = 'player@example.com';

/** Every mail that greets a player by name. */
const mails = [
  ['confirm your email', user => mail.sendVerificationEmail(to, 'tok', user)],
  ['welcome', user => mail.sendWelcomeEmail(to, user)],
  ['password reset', user => mail.sendPasswordResetEmail(to, 'tok', user)],
  ['confirm a new address', user => mail.sendEmailChangeConfirmationEmail(to, 'tok', user)],
  ['address change notice', user => mail.sendEmailChangeNoticeEmail(to, { pendingEmail: 'new@example.com', user })],
];

async function sent(send, user) {
  await send(user);
  expect(sendMailMock).toHaveBeenCalledTimes(1);
  return sendMailMock.mock.calls[0][0];
}

describe.each(mails)('the %s mail', (_name, send) => {
  it.each([
    ['a name stored escaped', 'O&#x27;Brien &lt;b&gt;', "O'Brien <b>", 'O&#x27;Brien &lt;b&gt;'],
    ['a name stored unescaped', "<img src=x> O'Brien", "<img src=x> O'Brien", '&lt;img src=x&gt; O&#x27;Brien'],
    ['a name typed as an escape code', '&amp;lt;b&amp;gt;', '&lt;b&gt;', '&amp;lt;b&amp;gt;'],
  ])('greets %s', async (_what, stored, text, html) => {
    const message = await sent(send, { firstName: stored, username: 'obrien' });

    expect(message.text).toContain(`Hi ${text},`);
    expect(message.html).toContain(`<p>Hi ${html},</p>`);
    expect(message.html).not.toContain('<b>');
    expect(message.html).not.toContain('<img');
  });

  it('falls back to the username, then to "there"', async () => {
    expect((await sent(send, { username: 'obrien' })).text).toContain('Hi obrien,');
    sendMailMock.mockClear();
    expect((await sent(send, {})).html).toContain('<p>Hi there,</p>');
  });
});

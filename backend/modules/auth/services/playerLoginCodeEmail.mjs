/** Deliver the optional player's one-time sign-in code. */

import logger from '../../../utils/logger.mjs';
import { generateEmailTemplate, generatePlainTextEmail } from '../../../utils/emailTemplates.mjs';
import { maskEmailAddress } from '../../../utils/emailIdentityPolicy.mjs';
import { captureEmailPreview, sendViaProvider } from '../../../utils/emailService.mjs';

export async function sendPlayerLoginCodeEmail(email, code) {
  const subject = 'Your Equoria sign-in code';
  const heading = 'Sign in to Equoria';
  const line = `Your Equoria sign-in code is ${code}. It expires in 10 minutes.`;
  const bodyHtml = `<p>${line}</p><p>If you did not ask for this code, change your password.</p>`;
  const bodyText = `${line}\n\nIf you did not ask for this code, change your password.`;
  const html = generateEmailTemplate(subject, heading, bodyHtml);
  const text = generatePlainTextEmail(heading, bodyText);

  if (process.env.NODE_ENV !== 'production') {
    captureEmailPreview('player-login-code', { to: email, subject, preview: line });
    logger.info('[EmailService] Player sign-in code (DEV MODE - not sent)', {
      to: maskEmailAddress(email),
      subject,
    });
    return { success: true, messageId: `dev-mode-player-login-${Date.now()}` };
  }

  const info = await sendViaProvider({ to: email, subject, html, text });
  logger.info('[EmailService] Player sign-in code sent', {
    to: maskEmailAddress(email),
    messageId: info?.messageId,
  });
  return { success: true, messageId: info?.messageId };
}

export default { sendPlayerLoginCodeEmail };

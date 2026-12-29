import type { APIResponse } from '@playwright/test';

/**
 * What a test may show of a sign-in or sign-up answer. A good answer holds the account's email
 * address and its form token, so only the status is given; a refusal adds the server's message.
 */
export async function safeAnswer(answer: APIResponse) {
  const status = answer.status();
  if (answer.ok()) return { status };
  const body = (await answer.json().catch(() => null)) as { message?: unknown } | null;
  return { status, message: body?.message ?? 'no message' };
}

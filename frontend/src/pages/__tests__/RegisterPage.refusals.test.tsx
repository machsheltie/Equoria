/**
 * Every answer sign-up can give is told in authored words (Equoria-abw20). The
 * server's text is only ever compared, never shown. The messages below are the
 * words of authRoutes.mjs, strongPasswordChain.mjs, authController.register and
 * the account-limit and conduct refusals; the made-up one stands for any other.
 *
 * Real RegisterPage, React Query and apiClient; only the HTTP transport is MSW.
 */

import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import RegisterPage from '../RegisterPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const madeUp = 'PrismaClientKnownRequestError near users_secret';

const unreachable = "Can't reach the stable. Check your connection and try again.";
const taken = 'An account with those details already exists. Change the marked field, or sign in.';
const markedField = 'Check the marked field, then try again.';
const details = 'Check your details, then try again.';
const ourSide = 'Registration failed on our side. Try again in a moment.';

const emailTaken = 'This email address is already registered.';
const usernameTaken = 'This username is already taken.';
const emailLine = 'Enter a valid email address.';
const usernameLine = 'Use 3 to 30 letters, numbers or underscores for your username.';
const passwordLine =
  'Use 12 to 128 characters, with a lowercase letter, an uppercase letter, a number and a special character (@$!%*?&).';
const firstNameLine = 'Enter a first name of 1 to 50 characters.';
const lastNameLine = 'Enter a last name of 1 to 50 characters.';
const firstNameCharacter =
  'Your first name has a character that cannot be saved. Type it again without it.';
const lastNameCharacter =
  'Your last name has a character that cannot be saved. Type it again without it.';
const birthLine = 'Enter your date of birth as a real date.';

const fields = {
  email: /email address/i,
  username: /username/i,
  password: /^password$/i,
  firstName: /first name/i,
  lastName: /last name/i,
  dateOfBirth: /date of birth/i,
} as const;

type Field = keyof typeof fields;

interface Row {
  status: number;
  message?: string;
  code?: string;
  banner: string;
  field?: Field;
  line?: string;
}

const rows: Row[] = [
  {
    status: 400,
    message: 'First name has a character that cannot be saved',
    banner: markedField,
    field: 'firstName',
    line: firstNameCharacter,
  },
  {
    status: 400,
    message: 'Last name has a character that cannot be saved',
    banner: markedField,
    field: 'lastName',
    line: lastNameCharacter,
  },
  {
    status: 409,
    message: 'User with this email already exists',
    banner: taken,
    field: 'email',
    line: emailTaken,
  },
  {
    status: 409,
    message: 'User with this username already exists',
    banner: taken,
    field: 'username',
    line: usernameTaken,
  },
  { status: 409, message: madeUp, banner: details },
  {
    status: 400,
    message: 'Valid email is required',
    banner: markedField,
    field: 'email',
    line: emailLine,
  },
  {
    status: 400,
    message: 'Username must be between 3 and 30 characters',
    banner: markedField,
    field: 'username',
    line: usernameLine,
  },
  {
    status: 400,
    message: 'Username can only contain letters, numbers, and underscores',
    banner: markedField,
    field: 'username',
    line: usernameLine,
  },
  {
    status: 400,
    message: 'Password must be between 12 and 128 characters long',
    banner: markedField,
    field: 'password',
    line: passwordLine,
  },
  {
    status: 400,
    message:
      'Password must contain at least one lowercase letter, one uppercase letter, one number, and one special character (@$!%*?&)',
    banner: markedField,
    field: 'password',
    line: passwordLine,
  },
  {
    status: 400,
    message: 'First name must be between 1 and 50 characters',
    banner: markedField,
    field: 'firstName',
    line: firstNameLine,
  },
  {
    status: 400,
    message: 'Last name must be between 1 and 50 characters',
    banner: markedField,
    field: 'lastName',
    line: lastNameLine,
  },
  {
    status: 400,
    message: 'Date of birth is required',
    banner: markedField,
    field: 'dateOfBirth',
    line: birthLine,
  },
  {
    status: 400,
    message: 'Date of birth must be a valid date (YYYY-MM-DD)',
    banner: markedField,
    field: 'dateOfBirth',
    line: birthLine,
  },
  {
    status: 400,
    message: 'You must be 13 or older to create an account',
    banner: 'You must be 13 or older to create an account.',
  },
  { status: 400, message: 'Username, email, and password are required', banner: details },
  { status: 400, message: madeUp, banner: details },
  {
    status: 403,
    code: 'accountLimitReached',
    message: madeUp,
    banner: 'This device already has four Equoria accounts, the most one player may have.',
  },
  {
    status: 403,
    code: 'accessBlocked',
    message: madeUp,
    banner: 'This connection can no longer be used to sign in or create an account.',
  },
  { status: 403, message: madeUp, banner: details },
  { status: 429, message: madeUp, banner: 'Too many tries. Wait a few minutes, then try again.' },
  { status: 500, message: madeUp, banner: ourSide },
  { status: 503, message: madeUp, banner: ourSide },
];

function submit() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const values: Record<string, string> = {
    firstName: 'John',
    lastName: 'Doe',
    username: 'johndoe',
    dateOfBirth: '1990-01-01',
    email: 'john@example.com',
    password: 'SecurePass123@',
  };
  for (const [field, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(fields[field as Field]), { target: { value } });
  }
  fireEvent.change(screen.getByLabelText(/confirm password/i), {
    target: { value: 'SecurePass123@' },
  });
  fireEvent.click(screen.getByRole('button', { name: /begin your journey/i }));
}

const banner = async (text: string) => {
  await waitFor(() => expect(document.querySelector('.auth-refusal')?.textContent).toBe(text));
};

describe('Sign-up refusals are told in authored words (Equoria-abw20)', () => {
  it.each(rows)('$status $code $message', async (row) => {
    server.use(
      http.post(`${base}/api/v1/auth/register`, () =>
        HttpResponse.json(
          { success: false, status: 'error', code: row.code, message: row.message },
          { status: row.status }
        )
      )
    );
    submit();

    await banner(row.banner);
    expect(document.body.textContent).not.toContain(madeUp);
    if (row.field) {
      expect(screen.getByLabelText(fields[row.field])).toHaveAccessibleDescription(row.line);
    }
    const marked = document.querySelectorAll('[aria-invalid="true"]');
    expect(marked).toHaveLength(row.field ? 1 : 0);
  });

  it('says the stable cannot be reached when nothing answers', async () => {
    server.use(http.post(`${base}/api/v1/auth/register`, () => HttpResponse.error()));
    submit();

    await banner(unreachable);
  });
});

describe('Sign-up refusals say what to do next (Equoria-5p7ks)', () => {
  const refuse = (status: number, code?: string, headers?: Record<string, string>) =>
    server.use(
      http.post(`${base}/api/v1/auth/register`, () =>
        HttpResponse.json(
          { success: false, status: 'error', code, message: madeUp },
          { status, headers }
        )
      )
    );
  const signInInstead = () =>
    screen.queryByRole('link', { name: 'Sign in to one of them instead.' });

  it('says how long the wait is when the server names it', async () => {
    refuse(429, undefined, { 'Retry-After': '900' });
    submit();

    await banner('Too many tries. Wait about 15 minutes, then try again.');
  });

  it('offers the sign-in page when the device has its four accounts', async () => {
    refuse(403, 'accountLimitReached');
    submit();

    await banner('This device already has four Equoria accounts, the most one player may have.');
    expect(signInInstead()).toHaveAttribute('href', '/login');
  });

  it('offers no such link for another refusal', async () => {
    refuse(403, 'accessBlocked');
    submit();

    await banner('This connection can no longer be used to sign in or create an account.');
    expect(signInInstead()).not.toBeInTheDocument();
  });
});

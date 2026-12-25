import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import LoginPage from '@/app/auth/login/page';
import { ID, renderScreen, stubApi } from './support';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

it('explains an ended session and still signs in with the Enter key', async () => {
  window.history.replaceState(null, '', '/auth/login?expired=1');
  const sent = stubApi({
    login: {
      data: {
        accessToken: 'new-token',
        user: { id: ID.user, email: 'a@example.test', firstName: 'A', lastName: 'B', status: 'active' },
        workspace: { id: ID.workspace, name: 'W', status: 'active', timeZone: null },
      },
    },
  });
  renderScreen(<LoginPage />);
  expect(await screen.findByText(/session has ended/)).toBeTruthy();
  // As a submit button it would come first in the form, and Enter would press it
  // instead of signing in. jsdom does not reproduce that, so check the cause.
  expect(screen.getByRole('button', { name: 'Try Again' }).getAttribute('type')).toBe('button');

  await userEvent.type(screen.getByLabelText(/Email/), 'a@example.test');
  await userEvent.type(screen.getByLabelText(/Password/), 'Password123{Enter}');
  await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
  expect(sent[0].body).toEqual({ email: 'a@example.test', password: 'Password123' });
  expect(localStorage.getItem('social_connect_token')).toBe('new-token');
});

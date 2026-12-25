import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RegisterPage from '@/app/auth/register/page';
import ResetPasswordPage from '@/app/auth/reset-password/page';
import SettingsPage from '@/app/dashboard/settings/page';
import { DashboardHeader } from '@/components/features/DashboardHeader';
import { getUser, getWorkspace, saveUser } from '@/lib/auth/session';
import { useSignedIn } from '@/lib/hooks/useSignedIn';
import type { Account, User, Workspace } from '@/types/api';
import { authResult, ID, renderScreen, stubApi } from './support';

let path = '/dashboard/settings';
vi.mock('next/navigation', () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
afterEach(() => { cleanup(); path = '/dashboard/settings'; window.location.hash = ''; });

const user: User = { id: ID.user, email: 'ada@example.test', firstName: 'Ada', lastName: 'Obi', status: 'active' };
const workspace: Workspace = { id: ID.workspace, name: 'Mama Bakes', status: 'active', timeZone: 'Africa/Lagos' };
const refusal = (status: number, message: string, fields?: Record<string, string>) =>
  new Response(JSON.stringify({ error: { code: status === 429 ? 'RATE_LIMIT_EXCEEDED' : status === 502 ? 'EXTERNAL_SERVICE_ERROR' : 'VALIDATION_ERROR', message, ...(fields ? { data: { fields } } : {}) } }), { status });

function Header() {
  return <DashboardHeader {...useSignedIn()} onLogout={vi.fn()} />;
}

/** The page below its header, with a server that remembers. `refuse` answers instead of it. */
async function show(start: Partial<Account> & { zone?: string | null } = {}) {
  const state = { account: { user, emailVerified: false, otherLogins: 0, ...start }, workspace: { ...workspace, timeZone: start.zone === undefined ? workspace.timeZone : start.zone } };
  delete (state.account as { zone?: unknown }).zone;
  const sent = stubApi({
    getNotifications: { data: { needsYou: [], published: [], newCount: 0, complete: true } },
    getWorkspace: () => ({ data: state.workspace }),
    getAccount: () => ({ data: state.account }),
    updateAccount: ({ body }) => {
      const { firstName, lastName } = body as User;
      state.account = { ...state.account, user: { ...state.account.user, firstName: firstName.trim(), lastName: lastName.trim() } };
      return { data: state.account.user };
    },
    updateWorkspace: ({ body }) => ({ data: (state.workspace = { ...state.workspace, ...(body as object) }) }),
    changePassword: () => { state.account = { ...state.account, otherLogins: 0 }; return { data: { message: 'ok' } }; },
    signOutOthers: () => { state.account = { ...state.account, otherLogins: 0 }; return { data: { message: 'ok' } }; },
    resendVerification: { data: { message: 'ok' } },
  });
  const server = fetch;
  let answers: Record<string, () => Response> = {};
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const refused = Object.entries(answers).find(([end]) => String(input).endsWith(end) && (init?.method !== 'GET' || end === '/auth/account?'));
    return refused ? refused[1]() : server(input, init);
  }));
  renderScreen(<><Header /><SettingsPage /></>, { user, workspace: state.workspace });
  await screen.findByRole('region', { name: 'Other devices' });
  const bodies = (name: string) => sent.filter((request) => request.name === name).map(({ body }) => body);
  return { state, bodies, refuse: (next: typeof answers) => { answers = next; } };
}
const part = (name: string) => within(screen.getByRole('region', { name }));
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = async (label: string, text: string) => {
  await userEvent.clear(field(label));
  if (text) await userEvent.type(field(label), text);
};
const isOff = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name }).disabled;

describe('Finding the settings', () => {
  it('leads there from the name, and on a phone from the menu', async () => {
    await show();
    const name = screen.getByRole('link', { name: 'Settings of Ada Obi' });
    expect([name.getAttribute('href'), name.getAttribute('aria-current')]).toEqual(['/dashboard/settings', 'page']);
    const inMenu = within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Settings' });
    expect(inMenu.getAttribute('href')).toBe('/dashboard/settings');
    // The two are never visible together
    expect([name.className.includes('hidden'), inMenu.className.includes('sm:hidden')]).toEqual([true, true]);
  });
});

describe('Your name', () => {
  it('is saved, and stands at the top at once', async () => {
    const { bodies } = await show();
    expect(isOff('Save name')).toBe(true);
    await type('First name', 'Adaeze');
    await press('Save name');
    expect(await part('Your name').findByText('Saved')).toBeTruthy();
    expect(bodies('updateAccount')).toEqual([{ firstName: 'Adaeze', lastName: 'Obi' }]);
    expect(screen.getByRole('link', { name: 'Settings of Adaeze Obi' })).toBeTruthy();
    expect(isOff('Save name')).toBe(true);
    await type('Last name', 'Obi ');
    expect(isOff('Save name'), 'only a space more').toBe(true);
    expect(part('Your name').queryByText('Saved'), 'said about the last save only').toBeNull();
  });

  it('says what is wrong at the field, and keeps what was typed', async () => {
    const { refuse } = await show();
    refuse({ '/auth/account': () => refusal(400, 'Validation failed.', { firstName: 'First name is required.' }) });
    await type('First name', '');
    await press('Save name');
    expect((await part('Your name').findByRole('alert')).textContent).toBe('First name is required.');
    refuse({ '/auth/account': () => { throw new TypeError('Failed to fetch'); } });
    await type('First name', 'Adaeze');
    await press('Save name');
    expect((await part('Your name').findByRole('alert')).textContent).toMatch(/^The server could not be reached/);
    expect(field('First name').value).toBe('Adaeze');
    expect(getUser()?.firstName).toBe('Ada');
  });

  it('shows a change made on another device, but never somebody else', async () => {
    await show({ user: { ...user, firstName: 'Adaora' } });
    expect(await screen.findByRole('link', { name: 'Settings of Adaora Obi' })).toBeTruthy();
    expect(field('First name').value).toBe('Adaora');
    saveUser({ ...user, id: ID.other, firstName: 'Ben' });
    expect(getUser()?.firstName).toBe('Adaora');
  });
});

describe('Workspace', () => {
  it('sends only what was changed', async () => {
    const { bodies } = await show();
    expect(isOff('Save workspace')).toBe(true);
    await type('Workspace name', 'Mama Bakes Lagos');
    await press('Save workspace');
    expect(await part('Workspace').findByText('Saved')).toBeTruthy();
    expect(screen.getByRole('banner').textContent).toMatch(/Mama Bakes Lagos/);
    fireEvent.change(field('Time zone'), { target: { value: 'Europe/Berlin' } });
    expect(part('Workspace').getByText(/still go out at the same real moment/)).toBeTruthy();
    await press('Save workspace');
    await waitFor(() => expect(bodies('updateWorkspace')).toEqual([{ name: 'Mama Bakes Lagos' }, { timeZone: 'Europe/Berlin' }]));
    await waitFor(() => expect(isOff('Save workspace')).toBe(true));
    expect(getWorkspace()?.timeZone).toBe('Europe/Berlin');
  });

  it('offers the zone of this device to a workspace without one', async () => {
    const { bodies } = await show({ zone: null });
    await waitFor(() => expect(isOff('Save workspace')).toBe(false));
    await press('Save workspace');
    await waitFor(() => expect(bodies('updateWorkspace')).toEqual([{ timeZone: field('Time zone').value }]));
  });

  it('never hides an error, also one about the zone', async () => {
    const { refuse } = await show();
    refuse({ '/workspace': () => refusal(400, 'Validation failed.', { timeZone: 'This time zone is not known.' }) });
    fireEvent.change(field('Time zone'), { target: { value: 'Europe/Berlin' } });
    await press('Save workspace');
    expect((await part('Workspace').findByRole('alert')).textContent).toBe('This time zone is not known.');
    refuse({ '/workspace': () => refusal(400, 'Validation failed.', { name: 'Workspace name is required.' }) });
    await type('Workspace name', ' ');
    await press('Save workspace');
    await waitFor(() => expect(part('Workspace').getAllByRole('alert').map(({ textContent }) => textContent)).toEqual(['Workspace name is required.']));
  });
});

describe('Email', () => {
  it('says whether it is confirmed, and "sent" only if it was', async () => {
    const { refuse } = await show();
    expect(part('Email').getByText('Not confirmed yet')).toBeTruthy();
    refuse({ '/auth/resend-verification': () => refusal(502, 'The email could not be sent. Please try again later.') });
    await press('Send the link again');
    expect((await part('Email').findByRole('alert')).textContent).toBe('The email could not be sent. Please try again later.');
    expect(part('Email').queryByText(/^Sent/)).toBeNull();
    refuse({});
    await press('Send the link again');
    expect(await part('Email').findByText('Sent. The link works for 24 hours.')).toBeTruthy();
    cleanup();
    await show({ emailVerified: true });
    expect(part('Email').getByText('Confirmed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send the link again' })).toBeNull();
  });
});

describe('Password', () => {
  const fill = async (current: string, next: string, again = next) => {
    for (const [label, text] of [['Current password', current], ['New password', next], ['New password again', again]]) await type(label, text);
  };
  const alerts = () => part('Password').queryAllByRole('alert').map(({ textContent }) => textContent);

  it('is checked before anything is sent', async () => {
    const { bodies } = await show();
    await press('Change password');
    expect(alerts()).toEqual(['Your current password is required.', 'Password must be at least 8 characters long.']);
    await fill('Password123', 'NewPassword456', 'NewPassword457');
    expect(alerts()).toEqual([]);
    await press('Change password');
    expect(alerts()).toEqual(['The two new passwords are not the same.']);
    await fill('Password123', 'é'.repeat(37));
    await press('Change password');
    expect(alerts()[0]).toMatch(/must not exceed 72 characters\. Accents/);
    expect(bodies('changePassword')).toEqual([]);
  });

  it('is changed, and does not stay on the page', async () => {
    const { bodies } = await show({ otherLogins: 2 });
    expect(part('Password').getByText(/All other browsers and devices are signed out/)).toBeTruthy();
    await fill('Password123', 'NewPassword456');
    await press('Change password');
    expect(await part('Password').findByText('Your password is changed.')).toBeTruthy();
    expect(bodies('changePassword')).toEqual([{ currentPassword: 'Password123', newPassword: 'NewPassword456' }]);
    expect(['Current password', 'New password', 'New password again'].map((label) => field(label).value)).toEqual(['', '', '']);
    expect(await screen.findByText('You are signed in only here.')).toBeTruthy();
  });

  it('keeps the user on the page if the current one is wrong or was tried too often', async () => {
    const { refuse } = await show();
    refuse({ '/auth/change-password': () => refusal(400, 'Your current password is not right.', { currentPassword: 'This is not your current password.' }) });
    await fill('Wrong12345', 'NewPassword456');
    await press('Change password');
    await waitFor(() => expect(alerts()).toEqual(['This is not your current password.']));
    expect(field('New password').value).toBe('NewPassword456');
    expect(getUser()).not.toBeNull();
    refuse({ '/auth/change-password': () => refusal(429, 'Too many attempts. Please try again after 15 minutes.') });
    await press('Change password');
    await waitFor(() => expect(alerts()).toEqual(['Too many attempts. Please try again after 15 minutes.']));
  });

  it('does not claim to know the outcome without an answer', async () => {
    const { refuse } = await show();
    refuse({ '/auth/change-password': () => { throw new TypeError('Failed to fetch'); } });
    await fill('Password123', 'NewPassword456');
    await press('Change password');
    await waitFor(() => expect(alerts()[0]).toMatch(/may or may not be changed/));
  });

  it('works with password managers', async () => {
    await show();
    const kinds = ['Current password', 'New password', 'New password again'].map((label) => [field(label).type, field(label).autocomplete]);
    expect(kinds).toEqual([['password', 'current-password'], ['password', 'new-password'], ['password', 'new-password']]);
    expect(document.querySelector<HTMLInputElement>('input[autocomplete="username"]')?.value).toBe('ada@example.test');
  });
});

describe('Other devices', () => {
  it('are signed out only after asking', async () => {
    const { bodies } = await show({ otherLogins: 2 });
    expect(part('Other devices').getByText('You are signed in on 2 other browsers or devices.')).toBeTruthy();
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await press('Sign them out');
    expect(ask).toHaveBeenCalledExactlyOnceWith('Sign out on 2 other browsers or devices?');
    expect(bodies('signOutOthers')).toEqual([]);
    ask.mockReturnValue(true);
    await press('Sign them out');
    expect(await screen.findByText('You are signed in only here.')).toBeTruthy();
    expect(part('Other devices').getByText(/can work for up to 10 more minutes/)).toBeTruthy();
    expect(bodies('signOutOthers')).toHaveLength(1);
    expect(part('Other devices').queryByRole('button')).toBeNull();
  });

  it('name one login as one', async () => {
    await show({ otherLogins: 1 });
    expect(part('Other devices').getByText('You are signed in on 1 other browser or device.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign it out' })).toBeTruthy();
  });
});

describe('When the account cannot be loaded', () => {
  it('the name, workspace and password can still be changed', async () => {
    let isBroken = true;
    stubApi({
      getNotifications: { data: { needsYou: [], published: [], newCount: 0, complete: true } }, getWorkspace: { data: workspace },
      getAccount: () => { if (isBroken) throw new TypeError('Failed to fetch'); return { data: { user, emailVerified: true, otherLogins: 0 } }; },
    });
    renderScreen(<SettingsPage />, { user, workspace });
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your email and devices could not be loaded.*The server could not be reached/);
    expect(screen.getAllByRole('region').map((region) => within(region).getByRole('heading').textContent)).toEqual(['Your name', 'Workspace', 'Password']);
    isBroken = false;
    await press('Try Again');
    expect(await screen.findByText('Confirmed')).toBeTruthy();
  });
});

describe('Choosing a password elsewhere', () => {
  const LONG = 'x'.repeat(73);
  it('has the same limits when registering', async () => {
    const sent = stubApi({ register: { data: authResult() } });
    renderScreen(<RegisterPage />);
    for (const [label, text] of [['Email', 'a@example.test'], ['Password', LONG], ['First Name', 'A'], ['Last Name', 'B'], ['Workspace Name', 'C']]) {
      fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`, 'i')), { target: { value: text } });
    }
    fireEvent.submit(document.querySelector('form')!);
    expect(await screen.findByText(/must not exceed 72 characters/)).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('and after "Forgot password"', async () => {
    window.location.hash = `#${'a'.repeat(64)}`;
    const sent = stubApi({ resetPassword: { data: { message: 'ok' } } });
    renderScreen(<ResetPasswordPage />);
    fireEvent.change(await screen.findByLabelText(/^New password/), { target: { value: LONG } });
    fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: LONG } });
    fireEvent.submit(document.querySelector('form')!);
    expect((await screen.findByRole('alert')).textContent).toMatch(/must not exceed 72 characters/);
    expect(sent).toEqual([]);
  });
});

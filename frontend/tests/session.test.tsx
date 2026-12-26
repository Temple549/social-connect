import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '@/app/auth/login/page';
import DashboardLayout from '@/app/dashboard/layout';
import { endpoints, request } from '@/lib/api/client';
import { uploadMedia } from '@/lib/api/media';
import { clearSession, getToken, isAuthenticated, loginAddress, safeReturnPath, saveSession } from '@/lib/auth/session';
import { authResult, dates, ID } from './support';

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/dashboard' }));

const assign = vi.fn();
const at = (address: string) => {
  const { pathname, search } = new URL(address, 'http://app.test');
  vi.stubGlobal('location', { pathname, search, assign });
};

type Reply = { status: number; body?: unknown } | 'offline';
const ended: Reply = { status: 401, body: { error: { code: 'AUTHENTICATION_ERROR', message: 'Your session has ended.' } } };
const renewed = (accessToken: string, changes = {}): Reply => ({ status: 200, body: { data: authResult({ accessToken, ...changes }) } });

/** A server that accepts one token at a time. Returns what it was asked, in order. */
function server(options: { valid: () => string; renew: () => Reply; logout?: () => Reply }) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const path = new URL(input).pathname.replace('/api/v1', '');
    const token = new Headers(init?.headers).get('Authorization')?.replace('Bearer ', '');
    // The bell in the header asks on its own; see notifications.test.tsx
    if (path === '/notifications') return new Response(JSON.stringify({ data: { needsYou: [], published: [], newCount: 0, complete: true } }));
    asked.push(token ? `${path} ${token}` : path);
    // The server is busy for a moment, so that requests really overlap
    await new Promise((resolve) => setTimeout(resolve, 5));
    const reply: Reply =
      path === '/auth/renew' ? options.renew()
      : path === '/auth/logout' ? options.logout!()
      : token === options.valid() ? { status: 200, body: { data: authResult().workspace } }
      : ended;
    if (reply === 'offline') throw new TypeError('Failed to fetch');
    expect(init?.credentials).toBe('include');
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  }));
  return asked;
}
const ask = (token = getToken()!) => request(endpoints.getWorkspace, { token });
const renewals = (asked: string[]) => asked.filter((path) => path === '/auth/renew').length;

beforeEach(() => {
  for (const mock of [assign, router.push, router.replace]) mock.mockClear();
  clearSession();
  at('/dashboard/calendar?month=2027-01');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('An ended access token', () => {
  it('is replaced, and the request is sent again once', async () => {
    saveSession(authResult({ accessToken: 'old' }));
    const asked = server({ valid: () => 'new', renew: () => renewed('new') });
    expect((await ask()).data.id).toBe(ID.workspace);
    expect(asked).toEqual(['/workspace old', '/auth/renew', '/workspace new']);
    expect(getToken()).toBe('new');
    expect(assign).not.toHaveBeenCalled();
    // A component that still holds the old one uses the new one
    await ask('old');
    expect(asked.at(-1)).toBe('/workspace new');
  });

  it('is replaced once for many requests at the same time', async () => {
    saveSession(authResult({ accessToken: 'old' }));
    const asked = server({ valid: () => 'new', renew: () => renewed('new') });
    await Promise.all(Array.from({ length: 8 }, () => ask()));
    expect(renewals(asked)).toBe(1);
    expect(asked.filter((path) => path === '/workspace new')).toHaveLength(8);
  });

  it('that ends in the middle of an upload does not lose the file', async () => {
    saveSession(authResult({ accessToken: 'old' }));
    server({ valid: () => 'new', renew: () => renewed('new') });
    const uploads: Array<[string, unknown]> = [];
    vi.stubGlobal('XMLHttpRequest', class extends EventTarget {
      upload = new EventTarget();
      status = 0;
      responseText = '';
      private token = '';
      open() {}
      setRequestHeader(_name: string, value: string) { this.token = value; }
      send(form: FormData) {
        uploads.push([this.token, (form.get('file') as File).name]);
        const works = this.token === 'Bearer new';
        this.status = works ? 201 : 401;
        this.responseText = JSON.stringify(works
          ? { data: { id: ID.other, workspace: ID.workspace, content: ID.content, uploadedBy: ID.user, type: 'image', url: 'u', publicId: 'p', fileName: 'a.jpg', mimeType: 'image/jpeg', size: 1, width: 1, height: 1, instagram: null, video: null, ...dates } }
          : (ended as { body: unknown }).body);
        setTimeout(() => this.dispatchEvent(new Event('load')));
      }
    });
    const media = await uploadMedia(ID.content, new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
    expect(media.id).toBe(ID.other);
    expect(uploads).toEqual([['Bearer old', 'a.jpg'], ['Bearer new', 'a.jpg']]);
  });

  it('is replaced a minute early, by this computer\'s own measure', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2001-01-01') }); // A clock that is years behind
    saveSession(authResult({ accessToken: 'old', expiresIn: 600 }));
    const asked = server({ valid: () => getToken()!, renew: () => renewed('new') });
    vi.setSystemTime(Date.now() + 530_000);
    await ask();
    expect(renewals(asked)).toBe(0);
    vi.setSystemTime(Date.now() + 20_000);
    await ask();
    expect(asked.slice(-2)).toEqual(['/auth/renew', '/workspace new']);
  });
});

describe('A login that', () => {
  it('has ended leads to the login page, and remembers the way back', async () => {
    saveSession(authResult({ accessToken: 'old' }));
    const asked = server({ valid: () => 'none', renew: () => ended });
    await expect(ask()).rejects.toMatchObject({ status: 401 });
    expect(asked).toEqual(['/workspace old', '/auth/renew']);
    expect(assign).toHaveBeenCalledExactlyOnceWith('/auth/login?expired=1&next=%2Fdashboard%2Fcalendar%3Fmonth%3D2027-01');
    expect(isAuthenticated()).toBe(false);
  });

  it('cannot be checked because of the connection stays open', async () => {
    let online = false;
    saveSession(authResult({ accessToken: 'old' }));
    server({ valid: () => 'new', renew: () => (online ? renewed('new') : 'offline') });
    await expect(ask()).rejects.toThrow('Failed to fetch');
    expect(assign).not.toHaveBeenCalled();
    expect(isAuthenticated()).toBe(true);
    online = true;
    expect((await ask()).data.id).toBe(ID.workspace);
  });

  it('cannot be renewed early still uses the time that is left', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    saveSession(authResult({ accessToken: 'old' }));
    const asked = server({ valid: () => 'old', renew: () => ({ status: 500, body: {} }) });
    vi.setSystemTime(Date.now() + 550_000);
    expect((await ask()).data.id).toBe(ID.workspace);
    expect(asked).toEqual(['/auth/renew', '/workspace old']);
  });

  it('now belongs to someone else never sends this page\'s request for them', async () => {
    for (const early of [false, true]) {
      vi.useFakeTimers({ toFake: ['Date'] });
      assign.mockClear();
      saveSession(authResult({ accessToken: 'old' }));
      if (early) vi.setSystemTime(Date.now() + 550_000);
      const asked = server({ valid: () => 'theirs', renew: () => renewed('theirs', { user: { ...authResult().user, id: ID.other } }) });
      await expect(ask()).rejects.toThrow(/Another account was signed in/);
      expect(asked.some((path) => path.endsWith('theirs'))).toBe(false);
      expect(assign).toHaveBeenCalledExactlyOnceWith('/dashboard');
      vi.useRealTimers();
    }
  });

  it('leaves nothing for scripts to read, and removes what older versions left', () => {
    for (const name of ['token', 'user', 'workspace']) localStorage.setItem(`social_connect_${name}`, 'x');
    saveSession(authResult({ accessToken: 'secret' }));
    expect([localStorage.length, sessionStorage.length, document.cookie]).toEqual([0, 0, '']);
  });
});

it('wrong credentials are not mistaken for an ended login', async () => {
  saveSession(authResult());
  const asked = server({ valid: () => 'x', renew: () => ended });
  await expect(request(endpoints.login, { body: { email: 'a@b.co', password: 'x' } })).rejects.toMatchObject({ status: 401 });
  expect(asked).toEqual(['/auth/login']);
  expect(assign).not.toHaveBeenCalled();
});

describe('The dashboard', () => {
  const open = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DashboardLayout><p>My posts</p></DashboardLayout>
      </QueryClientProvider>
    );

  it('opens after a reload without signing in again', async () => {
    const asked = server({ valid: () => 'new', renew: () => renewed('new') });
    open();
    expect(screen.queryByText('My posts')).toBeNull();
    expect(await screen.findByText('My posts')).toBeTruthy();
    expect(screen.getByText('A B')).toBeTruthy();
    expect(asked).toEqual(['/auth/renew']);
  });

  it('asks to sign in if the login has ended, and only then', async () => {
    let reply: Reply = 'offline';
    server({ valid: () => 'x', renew: () => reply });
    open();
    expect(await screen.findByText(/could not be reached/)).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    reply = ended;
    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/auth/login?next=%2Fdashboard%2Fcalendar%3Fmonth%3D2027-01'));
    expect(screen.queryByText('My posts')).toBeNull();
  });

  it('signs out on the server, clears the page and tells the other tabs', async () => {
    saveSession(authResult());
    const asked = server({ valid: () => 'x', renew: () => ended, logout: () => ({ status: 200, body: { data: { message: 'You are signed out.' } } }) });
    const heard: unknown[] = [];
    const other = new BroadcastChannel('social-connect-session');
    other.onmessage = ({ data }) => heard.push(data);
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Logout' }));
    await waitFor(() => expect(assign).toHaveBeenCalledExactlyOnceWith('/'));
    expect(asked).toEqual(['/auth/logout']);
    expect(isAuthenticated()).toBe(false);
    await waitFor(() => expect(heard).toEqual(['signed-out']));
    other.close();
  });

  it('never claims to be signed out when the server did not hear it', async () => {
    saveSession(authResult());
    let online = false;
    server({ valid: () => 'x', renew: () => ended, logout: () => (online ? { status: 200, body: { data: { message: 'ok' } } } : 'offline') });
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Logout' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/You are still signed in/);
    expect(assign).not.toHaveBeenCalled();
    online = true;
    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'));
  });

  it('closes when another tab signs out', async () => {
    saveSession(authResult());
    server({ valid: () => 'x', renew: () => ended });
    open();
    await screen.findByText('My posts');
    const other = new BroadcastChannel('social-connect-session');
    await act(async () => other.postMessage('signed-out'));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login'));
    expect(isAuthenticated()).toBe(false);
    other.close();
  });
});

describe('The login page', () => {
  const signIn = async () => {
    await userEvent.type(screen.getByLabelText(/Email/), 'a@example.test');
    await userEvent.type(screen.getByLabelText(/Password/), 'Password123{Enter}');
  };
  const bodies = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/auth/login')).map(([, init]) => JSON.parse(String(init?.body)));
  const answering = (renew: () => Reply) =>
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const reply = String(url).endsWith('/auth/login') ? renewed('fresh') : renew();
      if (reply === 'offline') throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify(reply.body), { status: reply.status });
    }));

  it('explains an ended login, signs in with Enter and returns to the same page', async () => {
    at('/auth/login?expired=1&next=%2Fdashboard%2Fcalendar%3Fmonth%3D2027-01');
    answering(() => ended);
    render(<LoginPage />);
    expect(await screen.findByText(/session has ended/)).toBeTruthy();
    // As a submit button it would come first in the form, and Enter would press it
    // instead of signing in. jsdom does not reproduce that, so check the cause.
    expect(screen.getByRole('button', { name: 'Try Again' }).getAttribute('type')).toBe('button');
    await signIn();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/dashboard/calendar?month=2027-01'));
    expect(bodies()).toEqual([{ email: 'a@example.test', password: 'Password123', keepSignedIn: false }]);
    expect(getToken()).toBe('fresh');
  });

  it('keeps people signed in only if they ask for it', async () => {
    at('/auth/login');
    answering(() => ended);
    render(<LoginPage />);
    const box = screen.getByRole('checkbox', { name: 'Keep me signed in' }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(screen.getByText(/Leave this off on a shared computer/)).toBeTruthy();
    await userEvent.click(box);
    await signIn();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/dashboard'));
    expect(bodies()[0].keepSignedIn).toBe(true);
  });

  it('lets someone who is still signed in go straight on', async () => {
    at('/auth/login?next=/dashboard/content');
    answering(() => renewed('still'));
    render(<LoginPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/dashboard/content'));
  });

  it('works while the server cannot be asked', async () => {
    at('/auth/login');
    answering(() => 'offline');
    render(<LoginPage />);
    await signIn();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/dashboard'));
  });
});

it('the way back leads only to the dashboard, never to another site', () => {
  for (const path of ['/dashboard', '/dashboard/content/abc', '/dashboard/calendar?month=2027-01', '/dashboard?x=1']) expect(safeReturnPath(path)).toBe(path);
  for (const path of [null, '', '/', '//evil.example', 'https://evil.example/dashboard', '/dashboard.evil.example', '/dashboardx', '/\\evil.example', '/dashboard/\\evil.example', 'javascript:alert(1)', '/auth/callback']) {
    expect(safeReturnPath(path)).toBe('/dashboard');
  }
  at('/auth/select-accounts');
  expect(loginAddress({ ended: true })).toBe('/auth/login?expired=1');
  at('/dashboard');
  expect(loginAddress()).toBe('/auth/login');
});

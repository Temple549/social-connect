import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CallbackPage from '@/app/auth/callback/page';
import SelectAccountsPage from '@/app/auth/select-accounts/page';
import AccountsPage from '@/app/dashboard/accounts/page';
import type { MetaDiscovery, SocialAccount } from '@/types/api';
import { DATE, dates, ID, renderScreen, stubApi } from './support';

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));
beforeEach(() => {
  router.push.mockClear();
  router.replace.mockClear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

const discovery: MetaDiscovery = {
  message: 'ok',
  connectionId: ID.other,
  missingPermissions: [],
  pages: [
    { pageId: 'page-1', pageName: 'Bakery', canPublish: true, instagramAccount: { id: 'ig-1', username: 'bakery', name: null } },
    { pageId: 'page-2', pageName: 'Read only', canPublish: false, instagramAccount: null },
  ],
  adAccounts: [],
};
const account = (changes: Partial<SocialAccount> = {}): SocialAccount => ({
  id: ID.facebook, platform: 'facebook', platformAccountId: 'page-1', accountName: 'Bakery', pageId: 'page-1',
  status: 'connected', tokenExpiresAt: null, dataAccessExpiresAt: null, lastCheckedAt: DATE,
  capabilities: { publish: true, comments: true, insights: true }, missingPermissions: [], ...dates, ...changes,
});
const failWith = (status: number, code: string, message: string) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code, message } }), { status })));

describe('Returning from Facebook', () => {
  it('finishes once, even though React runs effects twice, and hides the code', async () => {
    window.history.replaceState(null, '', '/auth/callback#code=the-code&state=the-state');
    const sent = stubApi({ completeMetaConnection: { data: discovery } });
    renderScreen(<StrictMode><CallbackPage /></StrictMode>);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/auth/select-accounts'));
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toEqual({ code: 'the-code', state: 'the-state' });
    expect(sent[0].url.toString()).not.toContain('the-code');
    expect(window.location.href).not.toContain('the-code');
    expect(JSON.parse(sessionStorage.getItem('meta_connection')!)).toEqual(discovery);
  });

  it.each([
    ['#error=denied', /You cancelled/],
    ['#error=failed', /did not complete/],
    ['', /did not complete/],
  ])('explains %s without calling the API', async (hash, message) => {
    window.history.replaceState(null, '', `/auth/callback${hash}`);
    const sent = stubApi({});
    renderScreen(<CallbackPage />);
    expect(await screen.findByText(message)).toBeTruthy();
    expect(sent).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Back to accounts' }));
    expect(router.replace).toHaveBeenCalledWith('/dashboard/accounts');
  });

  it('shows the server\'s reason when finishing fails', async () => {
    window.history.replaceState(null, '', '/auth/callback#code=c&state=s');
    failWith(400, 'VALIDATION_ERROR', 'Meta connection could not be completed. Please start again.');
    renderScreen(<CallbackPage />);
    expect(await screen.findByText(/Please start again/)).toBeTruthy();
    expect(sessionStorage.getItem('meta_connection')).toBeNull();
  });
});

describe('Choosing accounts', () => {
  const open = (data: MetaDiscovery) => {
    sessionStorage.setItem('meta_connection', JSON.stringify(data));
    renderScreen(<SelectAccountsPage />);
  };

  it('saves the chosen Page and Instagram account', async () => {
    const sent = stubApi({ selectSocialAccount: { data: account() } });
    open(discovery);
    expect(await screen.findByText('Your role does not allow publishing')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: /^Bakery/ }));
    await userEvent.click(screen.getByRole('radio', { name: /@bakery/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Connect Selected Accounts' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/dashboard/accounts?connected=true'));
    expect(sent.map(({ body }) => body)).toEqual([
      { connectionId: ID.other, pageId: 'page-1', platform: 'facebook' },
      { connectionId: ID.other, pageId: 'page-1', platform: 'instagram' },
    ]);
    expect(sessionStorage.getItem('meta_connection')).toBeNull();
  });

  it('connects only what was chosen when another Page has no Instagram account', async () => {
    const sent = stubApi({ selectSocialAccount: { data: account() } });
    open(discovery);
    await userEvent.click(await screen.findByRole('radio', { name: /^Bakery/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Connect Selected Accounts' }));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(sent.map(({ body }) => body)).toEqual([
      { connectionId: ID.other, pageId: 'page-1', platform: 'facebook' },
    ]);
  });

  it('says which account was saved when another fails', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls += 1;
      return calls === 1
        ? new Response(JSON.stringify({ data: account() }), { status: 201 })
        : new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'No linked Instagram account.' } }), { status: 404 });
    }));
    open(discovery);
    await userEvent.click(await screen.findByRole('radio', { name: /^Bakery/ }));
    await userEvent.click(screen.getByRole('radio', { name: /@bakery/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Connect Selected Accounts' }));
    expect(await screen.findByText('Facebook was connected. Instagram was not connected. No linked Instagram account.')).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('explains declined permissions, missing Instagram and no Pages', async () => {
    open({ ...discovery, missingPermissions: ['pages_manage_posts'], pages: [discovery.pages[1]] });
    expect(await screen.findByText('Publish to your Page')).toBeTruthy();
    expect(screen.getByText(/No Instagram account found/)).toBeTruthy();
    cleanup();
    open({ ...discovery, pages: [] });
    expect(await screen.findByText(/Nothing to connect was found/)).toBeTruthy();
  });

  it('sends people without a pending connection back', async () => {
    renderScreen(<SelectAccountsPage />);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/dashboard/accounts'));
  });
});

describe('Connection status', () => {
  it('shows every connected account, not only the first', async () => {
    stubApi({ listSocialAccounts: { data: [account(), account({ id: ID.other, accountName: 'Second Page' })] } });
    renderScreen(<AccountsPage />);
    expect(await screen.findByText('Bakery')).toBeTruthy();
    expect(screen.getByText('Second Page')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Connect Instagram' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Connect another account' })).toBeTruthy();
  });

  it('offers to ask again for declined permissions', async () => {
    const assign = vi.fn();
    const sent = stubApi({
      listSocialAccounts: { data: [account({ capabilities: { publish: false, comments: true, insights: true }, missingPermissions: ['pages_manage_posts'] })] },
      connectMeta: { data: { url: 'https://www.facebook.com/dialog' } },
    });
    const original = window.location;
    vi.stubGlobal('window', Object.create(window, { location: { value: { ...original, set href(value: string) { assign(value); } } } }));
    renderScreen(<AccountsPage />);
    expect(await screen.findByText('Publish: not allowed')).toBeTruthy();
    expect(screen.getByText('Publish to your Page')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Grant permissions' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://www.facebook.com/dialog'));
    expect(sent.find(({ name }) => name === 'connectMeta')?.url.searchParams.get('rerequest')).toBe('true');
  });

  it('turns a revoked connection into Expired with a way to reconnect', async () => {
    let status: SocialAccount['status'] = 'connected';
    stubApi({
      listSocialAccounts: () => ({ data: [account({ status })] }),
      verifySocialAccount: () => {
        status = 'expired';
        return { data: account({ status }) };
      },
    });
    renderScreen(<AccountsPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Check connection' }));
    expect(await screen.findByText('Expired')).toBeTruthy();
    const card = screen.getByText('Bakery').closest('.p-6') as HTMLElement;
    expect(within(card).getByRole('button', { name: 'Reconnect Facebook' })).toBeTruthy();
  });

  it('separates a Page role problem from a permission problem', async () => {
    stubApi({ listSocialAccounts: { data: [account({ capabilities: { publish: false, comments: true, insights: true } })] } });
    renderScreen(<AccountsPage />);
    expect(await screen.findByText(/Your role on this Page does not allow publishing/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Grant permissions' })).toBeNull();
  });
});

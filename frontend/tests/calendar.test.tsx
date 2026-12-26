// This device is set to New York while the workspace is in Lagos, six hours ahead in winter.
process.env.TZ = 'America/New_York';
import { cleanup, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarPage from '@/app/dashboard/calendar/page';
import RegisterPage from '@/app/auth/register/page';
import { PublishModal } from '@/components/features/PublishModal';
import type { AuthResult, CalendarPost, Content, SocialAccount, Workspace } from '@/types/api';
import { getWorkspace } from '@/lib/auth/session';
import { authResult, dates, ID, renderScreen, stubApi } from './support';

const router = { push: vi.fn(), replace: vi.fn() };
let search = '';
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(search),
}));

beforeEach(() => {
  // Wednesday, January 6, 1:00 PM in Lagos. Only the date is fixed; timers run as usual
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-06T12:00:00Z') });
  search = '';
  router.push.mockClear();
  router.replace.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

const workspace = (timeZone: string | null = 'Africa/Lagos'): Workspace => ({ id: ID.workspace, name: 'W', status: 'active', timeZone });
const publication = (dueAt: string, changes: Partial<CalendarPost['publications'][number]> = {}): CalendarPost['publications'][number] => ({
  id: ID.publication, platform: 'facebook', accountName: 'My page', status: 'pending', dueAt, ...changes,
});
const post = (caption: string, publications: CalendarPost['publications'], changes: Partial<CalendarPost> = {}): CalendarPost => ({
  id: ID.content, caption, status: 'scheduled', publications, ...changes,
});
const content = (status: Content['status'], scheduledAt: string | null = null): Content => ({
  id: ID.content, workspace: ID.workspace, createdBy: ID.user, caption: 'Weekend offer, in full', status, scheduledAt, ...dates,
});
const FRIDAY = '2027-01-08T08:00:00.000Z'; // 9:00 AM in Lagos
const offer = post('Weekend offer', [publication(FRIDAY)]);

const day = (date: string) => within(document.querySelector<HTMLElement>(`[data-day="${date}"]`)!);
const entry = (date: string, name: RegExp = /Weekend offer/) => day(date).getByRole('link', { name });
const show = async (
  posts: CalendarPost[] | (() => CalendarPost[]),
  extra: Parameters<typeof stubApi>[0] = {},
  session: Partial<AuthResult> = {}
) => {
  const sent = stubApi({
    getWorkspace: { data: workspace() },
    getCalendar: () => ({ data: { posts: typeof posts === 'function' ? posts() : posts, complete: true } }),
    getContent: { data: content('scheduled', FRIDAY) }, listMedia: { data: [] }, listPublications: { data: [] },
    ...extra,
  });
  renderScreen(<CalendarPage />, session);
  await waitFor(() => expect(screen.queryByText('Loading posts…')).toBeNull());
  return sent;
};
const only = (sent: Awaited<ReturnType<typeof show>>, name: string) => sent.filter((request) => request.name === name);

describe('The calendar', () => {
  it('puts posts on their day in the workspace, not on this device', async () => {
    expect(new Date(FRIDAY).getHours()).toBe(3);
    const sent = await show([post('Just after midnight', [publication('2027-01-11T23:30:00.000Z')])]);
    expect(entry('2027-01-12', /Just after midnight/).textContent).toMatch(/12:30 AM.*Facebook.*Scheduled/);
    expect(day('2027-01-11').queryByRole('link')).toBeNull();
    expect(await screen.findByText(/All times in Lagos/)).toBeTruthy();
    // Whole weeks, from Monday 00:00 to Monday 00:00 in Lagos
    expect(Object.fromEntries(only(sent, 'getCalendar')[0].url.searchParams)).toEqual({
      from: '2026-12-27T23:00:00.000Z', to: '2027-01-31T23:00:00.000Z',
    });
  });

  it('shows a post on each day its platforms are due, with its own status', async () => {
    await show([post('Two days', [
      publication('2027-01-04T08:00:00.000Z', { status: 'failed' }),
      publication(FRIDAY, { id: ID.other, platform: 'instagram' }),
    ])]);
    expect(entry('2027-01-04', /Two days/).textContent).toMatch(/Facebook.*Failed/);
    expect(entry('2027-01-08', /Two days/).textContent).toMatch(/Instagram.*Scheduled/);
  });

  it('goes to other months and keeps the month in the address', async () => {
    search = 'month=2026-12';
    await show([]);
    expect(screen.getByRole('heading', { name: 'December 2026' })).toBeTruthy();
    expect(screen.getByText(/Nothing is scheduled this month/)).toBeTruthy();
    const address = vi.spyOn(window.history, 'replaceState');
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(address).toHaveBeenCalledExactlyOnceWith(null, '', '/dashboard/calendar?month=2027-01');
    expect(router.replace, 'which would need the web server').not.toHaveBeenCalled();
    cleanup();
    search = 'month=2027-99';
    await show([]);
    expect(screen.getByRole('heading', { name: 'January 2027' })).toBeTruthy();
  });

  it('folds a full day, and admits when posts are missing', async () => {
    const many = Array.from({ length: 5 }, (_, number) =>
      post(`Post ${number}`, [publication(`2027-01-08T0${number}:00:00.000Z`)], { id: String(number).repeat(24) }));
    await show(many, { getCalendar: { data: { posts: many, complete: false } } });
    expect(day('2027-01-08').getAllByRole('link')).toHaveLength(3);
    await userEvent.click(screen.getByRole('button', { name: '+2 more' }));
    expect(day('2027-01-08').getAllByRole('link').map((link) => link.textContent!.match(/Post \d/)![0])).toEqual(many.map(({ caption }) => caption));
    expect(screen.getByText(/more posts than the calendar can show/)).toBeTruthy();
  });

  it('says when it cannot be read, and tries again', async () => {
    let works = false;
    stubApi({ getWorkspace: { data: workspace() }, getCalendar: () => {
      if (!works) throw new Error('No connection');
      return { data: { posts: [offer], complete: true } };
    } });
    renderScreen(<CalendarPage />);
    expect(await screen.findByText('No connection')).toBeTruthy();
    expect(screen.queryByText(/Nothing is scheduled/)).toBeNull();
    works = true;
    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(entry('2027-01-08')).toBeTruthy());
  });
});

describe('A waiting post', () => {
  const setField = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it('is moved with the keyboard alone, and the focus follows it', async () => {
    let due = FRIDAY;
    const sent = await show(() => [post('Weekend offer', [publication(due)])], {
      moveContent: ({ body }) => {
        due = (body as { scheduledAt: string }).scheduledAt;
        return { data: content('scheduled', due) };
      },
    });
    const user = userEvent.setup();
    entry('2027-01-08').focus();
    await user.keyboard('{Enter}');
    const window = await screen.findByRole('dialog', { name: 'Fri, Jan 8, 9:00 AM (Lagos)' });
    expect(await within(window).findByText('Weekend offer, in full')).toBeTruthy();
    within(window).getByRole('button', { name: 'Change time' }).focus();
    await user.keyboard('{Enter}');
    const move = await screen.findByRole('dialog', { name: 'Move this post?' });
    expect([(screen.getByLabelText('Date') as HTMLInputElement).value, (screen.getByLabelText('Time') as HTMLInputElement).value]).toEqual(['2027-01-08', '09:00']);
    expect((within(move).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    setField('Date', '2027-01-12');
    setField('Time', '18:30');
    within(move).getByRole('button', { name: 'Save' }).focus();
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Moved to Tue, Jan 12, 6:30 PM (Lagos).')).toBeTruthy();
    expect(only(sent, 'moveContent').map(({ body }) => body)).toEqual([{ scheduledAt: '2027-01-12T17:30:00.000Z', expectedAt: FRIDAY }]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(day('2027-01-08').queryByRole('link')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(entry('2027-01-12')));
  });

  const drag = (from: HTMLElement, to: string, drop = true) => {
    const target = document.querySelector<HTMLElement>(`[data-day="${to}"]`)!;
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(from, { dataTransfer });
    const over = createEvent.dragOver(target, { dataTransfer });
    fireEvent(target, over);
    if (drop) fireEvent.drop(target, { dataTransfer });
    fireEvent.dragEnd(from, { dataTransfer });
    // The browser allows a drop only where dragging over was accepted
    return over.defaultPrevented;
  };

  it('can be dragged, but nothing changes until Save', async () => {
    const sent = await show([offer], { moveContent: { data: content('scheduled') } });
    expect(drag(entry('2027-01-08'), '2027-01-12')).toBe(true);
    await screen.findByRole('dialog', { name: 'Move this post?' });
    expect([(screen.getByLabelText('Date') as HTMLInputElement).value, (screen.getByLabelText('Time') as HTMLInputElement).value]).toEqual(['2027-01-12', '09:00']);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(only(sent, 'moveContent')).toHaveLength(0);
    expect(entry('2027-01-08')).toBeTruthy();

    drag(entry('2027-01-08'), '2027-01-12');
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => expect(only(sent, 'moveContent').map(({ body }) => body)).toEqual([{ scheduledAt: '2027-01-12T08:00:00.000Z', expectedAt: FRIDAY }]));
  });

  it('cannot be dropped in the past or on its own day', async () => {
    await show([offer]);
    for (const date of ['2027-01-05', '2027-01-08']) {
      expect(drag(entry('2027-01-08'), date)).toBe(false);
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    expect(drag(entry('2027-01-08'), '2027-01-06', false)).toBe(true);
  });

  it('that changed elsewhere is not moved, says why and offers no second try', async () => {
    const sent = await show([offer]);
    const answer = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) =>
      init?.method === 'PATCH'
        ? new Response(JSON.stringify({ error: { code: 'CONFLICT', message: 'This post has changed or already started, so it was not moved.' } }), { status: 409 })
        : answer(input, init)));
    const reads = only(sent, 'getCalendar').length;
    drag(entry('2027-01-08'), '2027-01-12');
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/has changed or already started/);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByText(/Currently scheduled for/), 'which may no longer be true').toBeNull();
    expect(only(sent, 'getCalendar').length).toBeGreaterThan(reads);
  });

  it('can be cancelled', async () => {
    let posts = [offer];
    await show(() => posts, { unscheduleContent: () => { posts = []; return { data: content('draft') }; } });
    await userEvent.click(entry('2027-01-08'));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel schedule' }));
    expect(await screen.findByText(/The post is a draft again/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Weekend offer/ })).toBeNull();
  });

  it('whose account was disconnected is pointed out', async () => {
    await show([post('Weekend offer', [publication(FRIDAY, { accountName: null })])]);
    await userEvent.click(entry('2027-01-08'));
    expect(await screen.findByText(/The Facebook account of this post is no longer connected/)).toBeTruthy();
  });
});

it('a post that is not waiting can be opened, but not moved, dragged or cancelled', async () => {
  for (const status of ['queued', 'publishing', 'published', 'failed', 'needs_review'] as const) {
    await show([post('Weekend offer', [publication(FRIDAY, { status })])]);
    expect(entry('2027-01-08').getAttribute('draggable')).toBe('false');
    await userEvent.click(entry('2027-01-08'));
    await screen.findByRole('dialog');
    expect(screen.queryByRole('button', { name: /Change time|Cancel schedule/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open post' }).getAttribute('href')).toBe(`/dashboard/content/${ID.content}`);
    cleanup();
  }
});

describe('The time zone', () => {
  it('is asked once for a workspace without one, and never assumed', async () => {
    let saved = workspace(null);
    const sent = await show([offer], {
      getWorkspace: () => ({ data: saved }),
      updateWorkspace: ({ body }) => { saved = workspace((body as { timeZone: string }).timeZone); return { data: saved }; },
    });
    expect(await screen.findByText(/no time zone yet/)).toBeTruthy();
    expect(entry('2027-01-08').textContent).toMatch(/3:00 AM/);
    expect(only(sent, 'updateWorkspace')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Choose another' }));
    await userEvent.selectOptions(await screen.findByLabelText('Time zone'), 'Africa/Lagos');
    expect(screen.getByText(/same real moment/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/All times in Lagos/)).toBeTruthy();
    expect(only(sent, 'updateWorkspace').map(({ body }) => body)).toEqual([{ timeZone: 'Africa/Lagos' }]);
    await waitFor(() => expect(entry('2027-01-08').textContent).toMatch(/9:00 AM/));
    expect(getWorkspace()?.timeZone).toBe('Africa/Lagos');
  });

  it('comes from the sign-in if the server does not answer', async () => {
    await show([offer], { getWorkspace: () => { throw new Error('No connection'); } }, { workspace: workspace() });
    expect(entry('2027-01-08').textContent).toMatch(/9:00 AM/);
  });

  it('is proposed from this device when signing up', async () => {
    const sent = stubApi({ register: { data: authResult({ workspace: workspace() }) } });
    renderScreen(<RegisterPage />);
    for (const field of screen.getAllByRole('textbox')) await userEvent.type(field, field.getAttribute('type') === 'email' ? 'a@example.test' : 'Name');
    await userEvent.type(document.querySelector('input[type="password"]')!, 'Password123');
    await userEvent.click(screen.getByRole('button', { name: /create|sign up|register/i }));
    await waitFor(() => expect(sent.map(({ body }) => (body as { timeZone: string }).timeZone)).toEqual(['America/New_York']));
  });
});

describe('The publish window', () => {
  const account: SocialAccount = {
    id: ID.facebook, platform: 'facebook', platformAccountId: 'm', accountName: 'My page', pageId: 'p', status: 'connected',
    tokenExpiresAt: null, dataAccessExpiresAt: null, lastCheckedAt: null, capabilities: null, missingPermissions: [], ...dates,
  };
  const openWindow = async (timeZone: string) => {
    const sent = stubApi({
      getWorkspace: { data: workspace(timeZone) }, listSocialAccounts: { data: [account] }, listPublications: { data: [] },
      getContent: { data: content('draft') }, listMedia: { data: [] }, scheduleContent: { data: content('scheduled', FRIDAY) },
    });
    renderScreen(<PublishModal contentId={ID.content} onClose={() => {}} onSuccess={() => {}} />, { workspace: workspace(timeZone) });
    await userEvent.click(await screen.findByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Schedule' }));
    return sent;
  };
  const submit = () => screen.getAllByRole('button', { name: 'Schedule' }).at(-1) as HTMLButtonElement;

  it('is a proper dialog that schedules in the workspace\'s zone and names it', async () => {
    const sent = await openWindow('Africa/Lagos');
    expect(screen.getByRole('dialog', { name: 'Publish Content' })).toBeTruthy();
    expect(screen.getByText('Lagos time')).toBeTruthy();
    // It is 1:00 PM in Lagos; the current minute would be refused as past
    expect([(screen.getByLabelText('Date') as HTMLInputElement).value, (screen.getByLabelText('Time') as HTMLInputElement).value]).toEqual(['2027-01-06', '14:00']);
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-01-12' } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '09:00' } });
    await userEvent.click(submit());
    await waitFor(() => expect(sent.find(({ name }) => name === 'scheduleContent')?.body).toMatchObject({ scheduledAt: '2027-01-12T08:00:00.000Z' }));
  });

  it('refuses a time the clocks skip, and says which of two it uses', async () => {
    await openWindow('Europe/London');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-03-28' } });
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '01:30' } });
    expect(screen.getByText(/does not exist in London.*next possible time is 2:00 AM/)).toBeTruthy();
    expect(submit().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-10-31' } });
    expect(screen.getByText(/comes twice in London.*first one is used/)).toBeTruthy();
    expect(submit().disabled).toBe(false);
  });
});

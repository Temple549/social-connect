import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import { CountUp, Entrance } from '@/components/landing/motion';
import { PostDemo } from '@/components/landing/PostDemo';

// Exists only in a real build
vi.mock('next/font/google', () => ({ Outfit: () => ({ className: '', variable: '' }) }));
beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** A browser that can move things. Returns how to bring everything into view. */
function allowMovement({ isReduced = false } = {}) {
  const watchers: Array<(isIntersecting: boolean) => void> = [];
  vi.stubGlobal('matchMedia', () => ({ matches: isReduced }));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(report: (entries: Array<{ isIntersecting: boolean }>) => void) {
        watchers.push((isIntersecting) => report([{ isIntersecting }]));
      }
      observe() {}
      disconnect() {}
    }
  );
  return (isIntersecting = true) => act(() => watchers.forEach((tell) => tell(isIntersecting)));
}

const writing = () => screen.getByLabelText('Write a post');
const schedule = () => screen.getByRole('button', { name: 'Schedule it' });

describe('Trying it on the start page', () => {
  it('shows what is written on both platforms, and sends nothing anywhere', async () => {
    render(<PostDemo />);
    await userEvent.clear(writing());
    await userEvent.type(writing(), 'Meat pies, hot at noon');
    expect(screen.getAllByText(/Meat pies, hot at noon/, { selector: 'p' })).toHaveLength(2);
    await userEvent.click(screen.getByRole('radio', { name: 'Tuesday' }));
    await userEvent.click(schedule());
    expect(screen.getByText('Planned for Tuesday at 7:00 AM on Facebook and Instagram.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Do it for real' }).getAttribute('href')).toBe('/auth/register');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('says only what is chosen, and needs at least one platform', async () => {
    render(<PostDemo />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Facebook' }));
    await userEvent.click(schedule());
    expect(screen.getByText('Planned for Friday at 7:00 AM on Instagram.')).toBeTruthy();
    // A change is a new post, which is not planned yet
    await userEvent.click(screen.getByRole('checkbox', { name: 'Instagram' }));
    expect(screen.queryByText(/Planned for/)).toBeNull();
    expect((screen.getByRole('button', { name: 'Choose where it goes' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('The window that plays by itself', () => {
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const text = () => (screen.getByLabelText('Write a post') as HTMLTextAreaElement).value;

  it('schedules a post, writes the next one, and goes on', async () => {
    vi.useFakeTimers();
    const show = allowMovement();
    render(<PostDemo />);
    await pass(5_000);
    expect(screen.queryByText(/Planned for/), 'nobody looks at it yet').toBeNull();
    show();
    await pass(2_200);
    expect(screen.getByText('Planned for Friday at 7:00 AM on Facebook and Instagram.')).toBeTruthy();
    await pass(3_400);
    expect(text()).toMatch(/^Bir/);
    expect(text()).not.toBe('Birthday this week? Order your cake by Tuesday.');
    await pass(5_500);
    expect(screen.getByText(/Planned for Monday/)).toBeTruthy();
    expect(text()).toBe('Birthday this week? Order your cake by Tuesday.');
    // Out of sight it rests
    show(false);
    await pass(20_000);
    expect(screen.getByText(/Planned for Monday/)).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('belongs to the visitor from the first touch on, with a complete text', async () => {
    vi.useFakeTimers();
    const show = allowMovement();
    render(<PostDemo />);
    show();
    await pass(5_700);
    expect(text().length).toBeLessThan(40);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Try it yourself' }));
    expect(text()).toBe('Birthday this week? Order your cake by Tuesday.');
    expect(screen.queryByRole('button', { name: 'Try it yourself' })).toBeNull();
    fireEvent.change(writing(), { target: { value: 'My own words' } });
    await pass(20_000);
    expect(text()).toBe('My own words');
  });

  it('keeps the way to an account under the finger of who presses it', async () => {
    vi.useFakeTimers();
    const show = allowMovement();
    render(<PostDemo />);
    show();
    await pass(2_500);
    const link = screen.getByRole('link', { name: 'Do it for real' });
    fireEvent.pointerDown(link);
    await pass(20_000);
    expect(link.isConnected).toBe(true);
  });

  it('rests for people who switched movement off', async () => {
    vi.useFakeTimers();
    const show = allowMovement({ isReduced: true });
    render(<PostDemo />);
    show();
    await pass(20_000);
    expect(screen.queryByText(/Planned for/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try it yourself' })).toBeNull();
  });
});

describe('Parts further down', () => {
  const below = (isBelow: boolean) =>
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: isBelow ? 5_000 : 100 } as DOMRect);

  it('wait below the screen, and move once they are seen', () => {
    const show = allowMovement();
    below(true);
    const { container } = render(<Entrance>Hello</Entrance>);
    const stage = () => container.querySelector('[data-entrance]')!.getAttribute('data-entrance');
    expect(stage()).toBe('waiting');
    show();
    expect(stage()).toBe('shown');
  });

  it('are simply there without movement, or when they are already on the screen', () => {
    for (const [isReduced, isBelow] of [[true, true], [false, false]]) {
      allowMovement({ isReduced });
      below(isBelow);
      const { container } = render(<Entrance><CountUp to={1240} /></Entrance>);
      expect(container.querySelector('[data-entrance]')!.getAttribute('data-entrance')).toBe('plain');
      expect(container.textContent).toBe('1,240');
      cleanup();
    }
  });
});

describe('The start page', () => {
  it('has one goal, and every link leads somewhere', () => {
    render(<HomePage />);
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href')!);
    expect(links.filter((href) => href === '/auth/register')).toHaveLength(2);
    expect(new Set(links)).toEqual(new Set(['/auth/login', '/auth/register']));
    for (const href of links) expect(existsSync(join(__dirname, '../app', href, 'page.tsx')), href).toBe(true);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('says what can be connected, and that the bakery is an example', () => {
    render(<HomePage />);
    expect(screen.getByText(/Personal profiles cannot be connected/)).toBeTruthy();
    expect(screen.getByText(/videos of up to 100 MB/)).toBeTruthy();
    expect(within(screen.getByRole('contentinfo')).getByText(/are an example/)).toBeTruthy();
  });
});

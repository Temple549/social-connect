import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import { PostDemo } from '@/components/landing/PostDemo';

// Exists only in a real build
vi.mock('next/font/google', () => ({ Outfit: () => ({ className: '', variable: '' }) }));
beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
afterEach(cleanup);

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

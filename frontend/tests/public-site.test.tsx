import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import ErrorPage from '@/app/error';
import NotFoundPage from '@/app/not-found';
import nextConfig from '@/next.config';

afterEach(cleanup);

it('No other site can show this one in a frame, and every page says so', async () => {
  const [{ source, headers }] = await nextConfig.headers!();
  expect(source).toBe('/:path*');
  const values = Object.fromEntries(headers.map(({ key, value }) => [key, value]));
  expect(values['Content-Security-Policy']).toContain("frame-ancestors 'none'");
  expect(values['X-Frame-Options']).toBe('DENY');
  expect(values['X-Content-Type-Options']).toBe('nosniff');
  expect(values['Strict-Transport-Security']).toMatch(/max-age=\d{8}/);
  expect(nextConfig.poweredByHeader).toBe(false);
});

it('An unexpected error is explained, does not invite posting twice, and can be tried again', async () => {
  const reset = vi.fn();
  render(<ErrorPage error={new Error('provider-detail')} reset={reset} />);
  expect(screen.getByRole('alert').textContent).toMatch(/look at\s+the post before you publish it again/);
  expect(screen.queryByText(/provider-detail/)).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(reset).toHaveBeenCalledOnce();
});

it('A wrong address leads back to the dashboard', () => {
  render(<NotFoundPage />);
  expect(screen.getByRole('heading', { name: 'This page does not exist' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Go to the dashboard' }).getAttribute('href')).toBe('/dashboard');
});

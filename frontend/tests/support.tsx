import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import type { z } from 'zod';
import { saveSession } from '@/lib/auth/session';
import { endpoints, type EndpointContract, type EndpointName } from '@/lib/contracts';
import type { AuthResult } from '@/types/api';

export const ID = {
  workspace: 'a'.repeat(24),
  user: 'b'.repeat(24),
  content: 'c'.repeat(24),
  facebook: 'd'.repeat(24),
  instagram: 'e'.repeat(24),
  publication: 'f'.repeat(24),
  other: '1'.repeat(24),
};
export const DATE = '2026-12-01T10:00:00.000Z';
export const dates = { createdAt: DATE, updatedAt: DATE };

export interface SentRequest {
  name: EndpointName;
  url: URL;
  body: unknown;
}

type Replies = {
  [N in EndpointName]?:
    | z.input<(typeof endpoints)[N]['response']>
    | ((sent: SentRequest) => z.input<(typeof endpoints)[N]['response']>);
};

/**
 * Stand in for the backend at the network boundary. Every reply is checked
 * against the contract, so a test cannot pass using a shape the API never sends.
 */
export function stubApi(replies: Replies): SentRequest[] {
  const sent: SentRequest[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      const path = url.pathname.replace('/api/v1', '');
      const match = (Object.entries(endpoints) as Array<[EndpointName, EndpointContract]>).find(
        ([, endpoint]) =>
          endpoint.method === (init?.method ?? 'GET') &&
          new RegExp(`^${endpoint.path.replace(/:\w+/g, '[^/]+')}$`).test(path)
      );
      if (!match) throw new Error(`No endpoint for ${init?.method} ${path}`);
      const [name, endpoint] = match;
      const request = { name, url, body: init?.body instanceof FormData ? init.body : init?.body ? JSON.parse(String(init.body)) : undefined };
      if (endpoint.body) endpoint.body.parse(request.body);
      if (endpoint.query) endpoint.query.parse(Object.fromEntries(url.searchParams));
      sent.push(request);

      const reply = replies[name] as unknown;
      if (reply === undefined) throw new Error(`Unexpected request to ${name}`);
      const body = typeof reply === 'function' ? reply(request) : reply;
      return new Response(JSON.stringify(endpoint.response.parse(body)), {
        status: endpoint.status,
      });
    })
  );
  return sent;
}

/** Stand in for uploads, which use XMLHttpRequest. Returns the file names that were sent. */
export function stubUploads(answer: (attempt: number) => { status: number; body: unknown } | 'lost' | Promise<{ status: number; body: unknown }>): string[] {
  const sent: string[] = [];
  vi.stubGlobal(
    'XMLHttpRequest',
    class extends EventTarget {
      upload = new EventTarget();
      status = 0;
      responseText = '';
      open() {}
      setRequestHeader() {}
      async send(form: FormData) {
        sent.push((form.get('file') as File).name);
        this.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded: 40, total: 100 }));
        const reply = await answer(sent.length);
        if (reply === 'lost') {
          this.dispatchEvent(new Event('error'));
          return;
        }
        this.status = reply.status;
        this.responseText = JSON.stringify(reply.body);
        this.dispatchEvent(new Event('load'));
      }
    }
  );
  return sent;
}

export const authResult = (changes: Partial<AuthResult> = {}): AuthResult => ({
  accessToken: 'test-token',
  expiresIn: 600,
  user: { id: ID.user, email: 'a@example.test', firstName: 'A', lastName: 'B', status: 'active' },
  workspace: { id: ID.workspace, name: 'W', status: 'active', timeZone: null },
  ...changes,
});

/** Render as a signed-in user. */
export function renderScreen(screen: ReactElement, session: Partial<AuthResult> = {}) {
  saveSession(authResult(session));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{screen}</QueryClientProvider>);
}

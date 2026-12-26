import assert from 'node:assert/strict';
import { endpoints, EndpointContract, EndpointName, errorResponseSchema } from '../../contracts';

export interface CallOptions {
  token?: string;
  params?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
}

export interface CallResult {
  status: number;
  // Tests read many response shapes; the contract check above them provides the safety.
  body: any;
  text: string;
  setCookie: string | null;
}

/** Call a real endpoint over HTTP and check the whole response against its contract. */
export function createContractClient(baseUrl: () => string) {
  return async function call(name: EndpointName, options: CallOptions = {}): Promise<CallResult> {
    const endpoint: EndpointContract = endpoints[name];
    const path = endpoint.path.replace(/:(\w+)/g, (_match, key: string) => {
      const value = options.params?.[key];
      assert.ok(value, `${name} needs the parameter "${key}"`);
      return encodeURIComponent(value);
    });
    const query = options.query ? `?${new URLSearchParams(options.query)}` : '';
    const response = await fetch(`${baseUrl()}${path}${query}`, {
      method: endpoint.method,
      headers: {
        ...options.headers,
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
    });
    const text = await response.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      assert.fail(`${name} returned ${response.status} with a non-JSON body`);
    }

    const schema = response.status === endpoint.status ? endpoint.response : errorResponseSchema;
    const parsed = schema.safeParse(body);
    assert.ok(
      parsed.success,
      `${name} (${response.status}) breaks its contract: ${parsed.error?.issues
        .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
        .join('; ')}`
    );
    // Zod drops undeclared fields, so any difference means the API sent something extra.
    assert.deepEqual(body, parsed.data, `${name} sent undeclared fields`);
    return { status: response.status, body, text, setCookie: response.headers.get('set-cookie') };
  };
}

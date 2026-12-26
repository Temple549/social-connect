import { Response } from 'express';
import { z } from 'zod';
import type { EndpointContract } from '../contracts';

/**
 * Send a success response. The body is parsed with the endpoint's contract first,
 * so undeclared fields are removed and a wrong shape fails here, not in the client.
 */
export function respond<E extends EndpointContract>(
  res: Response,
  endpoint: E,
  body: z.input<E['response']>
): void {
  res.status(endpoint.status).json(endpoint.response.parse(body));
}

import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import type { EndpointContract } from '../contracts';
import { ValidationError } from '../errors';

function parse(schema: z.ZodType, value: unknown, fields: Record<string, string>): unknown {
  const result = schema.safeParse(value);
  if (result.success) {
    return result.data;
  }
  for (const issue of result.error.issues) {
    fields[issue.path.join('.') || 'body'] ??= issue.message;
  }
  return undefined;
}

/**
 * Validate a request against its endpoint contract and replace params, query and
 * body with the parsed values. Read a typed query with `queryOf`.
 */
export function validateRequest(endpoint: EndpointContract) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const fields: Record<string, string> = {};
    const params = endpoint.params && parse(endpoint.params, req.params, fields);
    const query = endpoint.query && parse(endpoint.query, req.query, fields);
    const body = endpoint.body && parse(endpoint.body, req.body ?? {}, fields);

    if (Object.keys(fields).length > 0) {
      next(new ValidationError('Validation failed.', { fields }));
      return;
    }

    if (endpoint.params) req.params = params as Request['params'];
    if (endpoint.body) req.body = body;
    if (endpoint.query) {
      // Express 5 defines req.query as a getter, so plain assignment fails.
      Object.defineProperty(req, 'query', { value: query, configurable: true, enumerable: true });
    }
    next();
  };
}

/** The query of a request that passed `validateRequest(endpoint)`. */
export function queryOf<E extends EndpointContract & { query: z.ZodType }>(
  req: Request,
  _endpoint: E
): z.output<E['query']> {
  return req.query as z.output<E['query']>;
}

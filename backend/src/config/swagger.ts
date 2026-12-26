import { z } from 'zod';
import {
  adAccountSchema,
  APP_NAME,
  authResultSchema,
  campaignInsightsSchema,
  campaignSchema,
  commentSchema,
  contentSchema,
  EndpointContract,
  endpoints,
  errorResponseSchema,
  mediaSchema,
  metricSchema,
  paginationSchema,
  publicationSchema,
  socialAccountSchema,
} from '../contracts';
import env from './env';

type JsonSchema = Record<string, unknown>;

function toJsonSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const { $schema: _dialect, ...json } = z.toJSONSchema(schema, { target: 'openapi-3.0', io }) as JsonSchema;
  return json;
}

/** Shown under "Schemas" in Swagger UI for reference. */
const documentedSchemas: Record<string, z.ZodType> = {
  AdAccount: adAccountSchema,
  AuthResult: authResultSchema,
  Campaign: campaignSchema,
  CampaignInsights: campaignInsightsSchema,
  Comment: commentSchema,
  Content: contentSchema,
  Media: mediaSchema,
  Metric: metricSchema,
  Pagination: paginationSchema,
  Publication: publicationSchema,
  SocialAccount: socialAccountSchema,
};

const errorDescriptions = {
  400: 'The request is not valid. Field errors are in error.data.fields.',
  401: 'The access token is missing, invalid or expired',
  403: 'Not allowed',
  404: 'Not found in this workspace',
  409: 'Conflicts with the current state',
  413: 'The upload is too large',
  429: 'Too many requests. Wait error.data.retryAfter seconds.',
  502: 'Meta or another outside service failed',
} as const;

function describeParameters(schema: z.ZodType | undefined, location: 'path' | 'query') {
  if (!schema) return [];
  const { properties = {}, required = [] } = toJsonSchema(schema, 'input') as {
    properties?: Record<string, JsonSchema>;
    required?: string[];
  };
  return Object.entries(properties).map(([name, property]) => ({
    name,
    in: location,
    required: location === 'path' || required.includes(name),
    schema: property,
  }));
}

function describeOperation(operationId: string, endpoint: EndpointContract) {
  const isProtected = endpoint.access !== 'public';
  const hasInput = Boolean(endpoint.params || endpoint.query || endpoint.body || endpoint.upload);
  const errorStatuses: Array<keyof typeof errorDescriptions> = [
    ...(hasInput ? ([400] as const) : []),
    ...(isProtected || endpoint.tag === 'Authentication' ? ([401] as const) : []),
    ...(isProtected ? ([403] as const) : []),
    ...(endpoint.params ? ([404] as const) : []),
    ...(endpoint.method !== 'GET' && endpoint.method !== 'DELETE' ? ([409] as const) : []),
    ...(endpoint.upload ? ([413] as const) : []),
    ...(endpoint.access === 'public' || endpoint.upload ? ([429] as const) : []),
    ...(['Accounts', 'Comments', 'Analytics'].includes(endpoint.tag) || endpoint.upload
      ? ([502] as const)
      : []),
  ];

  return {
    operationId,
    tags: [endpoint.tag],
    summary: endpoint.summary,
    ...(endpoint.access === 'operator' && {
      description: 'Limited to user IDs listed in OPERATOR_USER_IDS.',
    }),
    ...(isProtected && { security: [{ bearerAuth: [] }] }),
    parameters: [
      ...describeParameters(endpoint.params, 'path'),
      ...describeParameters(endpoint.query, 'query'),
    ],
    ...(endpoint.body && {
      requestBody: {
        required: true,
        content: { 'application/json': { schema: toJsonSchema(endpoint.body, 'input') } },
      },
    }),
    ...(endpoint.upload && {
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              required: ['file'],
              properties: { file: { type: 'string', format: 'binary' } },
            },
          },
        },
      },
    }),
    responses: {
      [endpoint.status]: {
        description: endpoint.status === 302 ? 'Redirect' : 'Success',
        ...(endpoint.status !== 302 && {
          content: { 'application/json': { schema: toJsonSchema(endpoint.response, 'output') } },
        }),
      },
      ...Object.fromEntries(
        errorStatuses.map((status) => [
          status,
          {
            description: errorDescriptions[status],
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
          },
        ])
      ),
    },
  };
}

const paths: Record<string, Record<string, unknown>> = {};
for (const [name, endpoint] of Object.entries(endpoints)) {
  const path = endpoint.path.replace(/:(\w+)/g, '{$1}');
  paths[path] = { ...paths[path], [endpoint.method.toLowerCase()]: describeOperation(name, endpoint) };
}

/** OpenAPI document generated from src/contracts, so it cannot drift from the API. */
export const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: `${APP_NAME} API`,
    version: '1.0.0',
    description:
      'Success: { data } or, for growing lists, { data, pagination }. ' +
      'Errors: { error: { code, message, data? } }. Dates are ISO 8601 in UTC; missing values are null.',
  },
  servers: [{ url: `/api/${env.API_VERSION}` }],
  tags: [...new Set(Object.values(endpoints).map(({ tag }) => tag))].map((name) => ({ name })),
  paths,
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Error: toJsonSchema(errorResponseSchema, 'output'),
      ...Object.fromEntries(
        Object.entries(documentedSchemas).map(([name, schema]) => [name, toJsonSchema(schema, 'output')])
      ),
    },
  },
};

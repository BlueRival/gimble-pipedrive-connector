import { LimitRule } from '@gimble/core/connector';
import { z } from 'zod';
import { API_VERSION } from './api.js';

/** The settings of the operator, set once for every account. */
export const Options = z
  .strictObject({
    /** The client id of the operator's Pipedrive app. With it and the secret, people sign in through the browser. */
    clientId: z.string().min(1).exactOptional(),
    clientSecret: z.string().min(1).exactOptional(),
    defaultVersion: z.enum([API_VERSION]).exactOptional(),
    /** The request limits, in place of the connector's own. For accounts on a plan that allows more. */
    limits: z.array(LimitRule).readonly().exactOptional(),
    /** How long one try of a request may take. The default is 30 seconds. */
    timeoutMs: z.number().int().positive().exactOptional(),
  })
  .refine((options) => (options.clientId === undefined) === (options.clientSecret === undefined), {
    path: ['clientSecret'],
    error: 'Give clientId and clientSecret together, or neither.',
  })
  .readonly();
export type Options = z.infer<typeof Options>;
/** What `new Pipedrive()` takes. */
export type PipedriveOptions = z.input<typeof Options>;

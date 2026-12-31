// The facts about Pipedrive that do not depend on the options, from:
// https://pipedrive.readme.io/docs/marketplace-oauth-authorization (one organization per grant, the refresh token)
// https://pipedrive.readme.io/docs/core-api-concepts-rate-limiting (burst limits per token, per 2 seconds)
import type { InputField, LimitRule } from '@gimble/core/connector';

/**
 * The docs count over 2 seconds. A sandbox refused 20 requests every 2 seconds and took 20 every 2.5 (2026-12-24),
 * and after a refusal it refuses the next ones too.
 */
const windowMs = 2500;

export const displayName = 'Pipedrive';

/** What to ask a person who signs in with a key. */
export const apiToken: InputField = {
  key: 'apiToken',
  label: 'API token',
  help: 'The personal API token of a Pipedrive user, from Personal preferences, API.',
  type: 'secret',
  required: true,
};

/** The hosts that credentials go to. */
export const allowedHosts = ['oauth.pipedrive.com', 'api.pipedrive.com', '*.pipedrive.com'] as const;

/**
 * The lowest plan's burst limits, which count per token: 80 for an OAuth app, 20 for an API token, less 2 for the
 * requests of a sign-in with that token, which core does not count. The option `limits` replaces them. Search has its
 * own, lower limit on every plan and with every kind of token.
 */
export const limits: readonly LimitRule[] = [
  { kind: 'rate', scope: 'grant', credentialKinds: ['oauth'], limit: 80, windowMs },
  { kind: 'rate', scope: 'grant', credentialKinds: ['api_key'], limit: 18, windowMs },
  {
    kind: 'rate',
    scope: 'grant',
    operations: ['organization.search', 'contact.search', 'lead.search', 'deal.search'],
    limit: 10,
    windowMs,
  },
];

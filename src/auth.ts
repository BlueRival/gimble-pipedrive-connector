// Sign-in, token refresh, revocation and API token checks, written from:
// https://pipedrive.readme.io/docs/marketplace-oauth-authorization (authorize, code exchange, refresh, api_domain)
// https://pipedrive.readme.io/docs/core-api-concepts-authentication (the x-api-token header)
// https://developers.pipedrive.com/docs/api/v1/openapi.yaml (GET /users/me: organization id and name)
// https://pipedrive.readme.io/docs/app-uninstallation (revoke: the refresh token ends the installation)
import { Instant } from '@gimble/core';
import {
  type AuthContext,
  type BrowserSignIn,
  type ConnectorAuth,
  Credentials,
  type DirectSignIn,
  fail,
  type HttpRequest,
  type Outcome,
  SignedIn,
} from '@gimble/core/connector';
import { AUTHORIZE_URL, REVOKE_URL, TOKEN_URL, v1 } from './api.js';
import { classify } from './classify.js';
import type { Options } from './options.js';
import { apiToken } from './profile.js';
import { Me, Token } from './vendor/auth.js';

type Client = Readonly<{ clientId: string; clientSecret: string }>;

/** How the credentials go on a request: an access token as a bearer token, an API token in its own header. */
export function apply(credentials: Credentials) {
  if (credentials.kind === 'oauth') return { headers: { authorization: `Bearer ${credentials.accessToken}` } };
  return { headers: { 'x-api-token': credentials.apiKey } };
}

/** Reads the organization the credentials belong to: its id becomes the tenant id. */
async function organization(ctx: AuthContext, credentials: Credentials): Promise<Outcome<SignedIn>> {
  const request: HttpRequest = {
    method: 'GET',
    url: v1(credentials, 'users/me'),
    operation: 'user.me',
    retrySafe: true,
    auth: 'none',
  };
  const got = await ctx.http.json({ ...request, ...apply(credentials) }, Me, classify);
  if (!got.ok) return got;
  const { company_id: id, company_name: name } = got.value.value.data;
  if (id === undefined) return fail('response_invalid', 'The CRM did not name the organization of this sign-in.');
  const tenant = { tenantId: String(id), attributes: {}, ...(name ? { name } : {}) };
  return { ok: true, value: SignedIn.parse({ credentials, tenant }) };
}

function credentialsOf(ctx: AuthContext, token: Token): Credentials {
  const expiresAt = Instant.parse(new Date(ctx.clock.now() + token.expires_in * 1000).toISOString());
  const scopes = token.scope?.split(/[ ,]+/).filter((scope) => scope !== '');
  return Credentials.parse({
    kind: 'oauth',
    accessToken: token.access_token,
    accessTokenExpiresAt: expiresAt,
    attributes: { apiDomain: new URL(token.api_domain).origin },
    ...(token.refresh_token === undefined ? {} : { refreshToken: token.refresh_token }),
    ...(scopes === undefined ? {} : { scopes }),
  });
}

/** Revokes the refresh token, which ends the sign-in and uninstalls the app in the customer's account. */
async function revoke(ctx: AuthContext, credentials: Credentials, client: Client): Promise<Outcome<void>> {
  if (credentials.kind !== 'oauth' || credentials.refreshToken === undefined) {
    return fail('unsupported', 'Only a sign-in with a refresh token can be revoked here.');
  }
  const request: HttpRequest = {
    method: 'POST',
    url: REVOKE_URL,
    operation: 'oauth.revoke',
    retrySafe: true,
    auth: { kind: 'basic', user: client.clientId, password: client.clientSecret },
    body: { kind: 'form', value: { token: credentials.refreshToken, token_type_hint: 'refresh_token' } },
  };
  const done = await ctx.http.text(request, classify);
  return done.ok ? { ok: true, value: undefined } : done;
}

type Ask = (ctx: AuthContext, form: Readonly<Record<string, string>>) => Promise<Outcome<Credentials>>;

/** Asks the token address for a token, as the app. */
const tokenFrom =
  ({ clientId, clientSecret }: Client): Ask =>
  async (ctx, form) => {
    const request: HttpRequest = {
      method: 'POST',
      url: TOKEN_URL,
      operation: 'oauth.token',
      retrySafe: false,
      auth: { kind: 'basic', user: clientId, password: clientSecret },
      body: { kind: 'form', value: form },
    };
    const got = await ctx.http.json(request, Token, classify);
    return got.ok ? { ok: true, value: credentialsOf(ctx, got.value.value) } : got;
  };

/** The sign-in of a person at the CRM, which sends the browser back with `code` and `state`. */
const browserSignIn = (clientId: string, token: Ask): BrowserSignIn => ({
  fields: [],
  // Not in the docs. A sign-in with a challenge was refused without its answer (2026-12-26).
  pkce: true,
  authorizationUrl: ({ returnUrl, state, pkceChallenge }) => {
    const pkce = pkceChallenge === undefined ? {} : { code_challenge: pkceChallenge, code_challenge_method: 'S256' };
    const query = { client_id: clientId, redirect_uri: returnUrl, state, ...pkce };
    return { ok: true, value: `${AUTHORIZE_URL}?${new URLSearchParams(query).toString()}` };
  },
  exchange: async (ctx, { returnUrl, returned, pkceVerifier }) => {
    const verifier = pkceVerifier === undefined ? {} : { code_verifier: pkceVerifier };
    const code = returned['code'] ?? '';
    const got = await token(ctx, { grant_type: 'authorization_code', code, redirect_uri: returnUrl, ...verifier });
    return got.ok ? organization(ctx, got.value) : got;
  },
});

function withApp(client: Client): Omit<ConnectorAuth, 'apply'> {
  const token = tokenFrom(client);
  return {
    oauth: browserSignIn(client.clientId, token),
    refresh: async (ctx, credentials) => {
      if (credentials.kind !== 'oauth' || credentials.refreshToken === undefined) {
        return fail('auth_required', 'These credentials cannot be refreshed. Sign in again.');
      }
      return token(ctx, { grant_type: 'refresh_token', refresh_token: credentials.refreshToken });
    },
    revoke: (ctx, credentials) => revoke(ctx, credentials, client),
  };
}

/** A user's personal API token, which a person copies from the CRM. */
const key: DirectSignIn = {
  fields: [apiToken],
  signIn: async (ctx, values) => {
    const apiKey = values[apiToken.key]?.trim() ?? '';
    if (apiKey === '') {
      const issues = [{ path: apiToken.key, message: 'Enter the API token.' }];
      return fail('validation_failed', 'The API token is missing.', { issues });
    }
    return organization(ctx, Credentials.parse({ kind: 'api_key', apiKey, attributes: {} }));
  },
};

/** The ways to sign in: an API token always, and the browser when the options have the id and secret of an app. */
export function authFor({ clientId, clientSecret }: Options): ConnectorAuth {
  if (clientId === undefined || clientSecret === undefined) return { apply, key };
  return { apply, key, ...withApp({ clientId, clientSecret }) };
}

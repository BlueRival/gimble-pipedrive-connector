// Sign-in, token refresh, revocation and API token checks, written from:
// https://pipedrive.readme.io/docs/marketplace-oauth-authorization (authorize, code exchange, refresh, api_domain)
// https://pipedrive.readme.io/docs/core-api-concepts-authentication (the x-api-token header)
// https://developers.pipedrive.com/docs/api/v1/openapi.yaml (GET /users/me: company id and name)
// https://pipedrive.readme.io/docs/app-uninstallation (revoke: the refresh token ends the installation)
import { Instant } from '@gimble/server';
import {
  type AuthContext,
  type ConnectorAuth,
  Credentials,
  fail,
  type HttpRequest,
  type Outcome,
  SignedIn,
} from '@gimble/server/connector';
import { AUTHORIZE_URL, REVOKE_URL, TOKEN_URL, v1 } from './api.js';
import { classify } from './classify.js';
import type { Options } from './options.js';
import { Me, Token } from './vendor/auth.js';

type Client = Readonly<{ clientId: string; clientSecret: string }>;

/** How the credentials go on a request: an access token as a bearer token, an API token in its own header. */
export function apply(credentials: Credentials) {
  if (credentials.kind === 'oauth') return { headers: { authorization: `Bearer ${credentials.accessToken}` } };
  return { headers: { 'x-api-token': credentials.apiKey } };
}

/** Reads the company the credentials belong to: its id becomes the tenant id. */
async function company(ctx: AuthContext, credentials: Credentials): Promise<Outcome<SignedIn>> {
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
  if (id === undefined) return fail('response_invalid', 'The CRM did not name the company of this sign-in.');
  const tenant = { tenantId: String(id), attributes: {}, ...(name ? { name } : {}) };
  return { ok: true, value: SignedIn.parse({ credentials, tenants: [tenant] }) };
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

/** Where a person signs in, with the PKCE challenge that the exchange answers. */
const signInAddress =
  (clientId: string): NonNullable<ConnectorAuth['authorizationUrl']> =>
  ({ redirectUri, state, pkceChallenge }) => {
    const pkce = pkceChallenge === undefined ? {} : { code_challenge: pkceChallenge, code_challenge_method: 'S256' };
    const query = { client_id: clientId, redirect_uri: redirectUri, state, ...pkce };
    return `${AUTHORIZE_URL}?${new URLSearchParams(query).toString()}`;
  };

function oauth({ clientId, clientSecret }: Client): Omit<ConnectorAuth, 'apply'> {
  const token = async (ctx: AuthContext, form: Readonly<Record<string, string>>) => {
    const request: HttpRequest = {
      method: 'POST',
      url: TOKEN_URL,
      operation: 'oauth.token',
      retrySafe: false,
      auth: { kind: 'basic', user: clientId, password: clientSecret },
      body: { kind: 'form', value: form },
    };
    const got = await ctx.http.json(request, Token, classify);
    return got.ok ? { ok: true as const, value: credentialsOf(ctx, got.value.value) } : got;
  };
  return {
    authorizationUrl: signInAddress(clientId),
    exchange: async (ctx, { redirectUri, callbackParams, pkceVerifier }) => {
      const verifier = pkceVerifier === undefined ? {} : { code_verifier: pkceVerifier };
      const code = callbackParams['code'] ?? '';
      const got = await token(ctx, { grant_type: 'authorization_code', code, redirect_uri: redirectUri, ...verifier });
      return got.ok ? company(ctx, got.value) : got;
    },
    refresh: async (ctx, credentials) => {
      if (credentials.kind !== 'oauth' || credentials.refreshToken === undefined) {
        return fail('auth_required', 'These credentials cannot be refreshed. Sign in again.');
      }
      return token(ctx, { grant_type: 'refresh_token', refresh_token: credentials.refreshToken });
    },
    revoke: (ctx, credentials) => revoke(ctx, credentials, { clientId, clientSecret }),
  };
}

/** The auth functions for the options: OAuth when the app's client id is given, otherwise API tokens. */
export function authFor(options: Options): ConnectorAuth {
  const verifyApiKey: ConnectorAuth['verifyApiKey'] = (ctx, { apiKey }) =>
    company(ctx, Credentials.parse({ kind: 'api_key', apiKey, attributes: {} }));
  const { clientId, clientSecret } = options;
  if (clientId === undefined || clientSecret === undefined) return { apply, verifyApiKey };
  return { apply, verifyApiKey, ...oauth({ clientId, clientSecret }) };
}

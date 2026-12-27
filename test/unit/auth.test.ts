import { fail } from '@gimble/server/connector';
import { describe, expect, it } from 'vitest';
import { authFor } from '../../src/auth.js';
import { manifest } from '../../src/manifest.js';
import { setupFor } from '../../src/setup.js';
import { authContext, fakeHttp } from './http.js';

const client = { clientId: 'client-1', clientSecret: 'secret-1' };
const token = {
  access_token: 'access-1',
  token_type: 'bearer',
  refresh_token: 'refresh-1',
  scope: 'base,deals:full',
  expires_in: 3599,
  api_domain: 'https://example-co.pipedrive.com',
};
const me = {
  success: true,
  data: {
    id: 1,
    name: 'Ada Example',
    default_currency: 'EUR',
    timezone_name: 'Europe/Berlin',
    company_id: 5001,
    company_name: 'Example Co',
    company_domain: 'example-co',
  },
};

function oauth() {
  const auth = authFor(client);
  if (auth.exchange === undefined || auth.refresh === undefined || auth.revoke === undefined) throw new Error('oauth');
  return { ...auth, exchange: auth.exchange, refresh: auth.refresh, revoke: auth.revoke };
}

describe('auth', () => {
  it('builds the sign-in address with the client id, redirect and state, and no scope', () => {
    const address = oauth().authorizationUrl?.({ redirectUri: 'https://a.test/cb', state: 's1', attributes: {} });
    const url = new URL(address ?? '');
    expect(url.origin + url.pathname).toBe('https://oauth.pipedrive.com/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'client-1',
      redirect_uri: 'https://a.test/cb',
      state: 's1',
    });
  });

  it('sends the PKCE challenge in the sign-in address, and its answer with the code', async () => {
    const { http, sent } = fakeHttp([token, me]);
    const redirectUri = 'https://a.test/cb';
    const input = { redirectUri, state: 's1', attributes: {}, pkceChallenge: 'challenge-1' };
    const { searchParams } = new URL(oauth().authorizationUrl?.(input) ?? '');
    const callback = { redirectUri, callbackParams: { code: 'code-1' }, attributes: {}, pkceVerifier: 'verifier-1' };
    await oauth().exchange(authContext(http), callback);
    expect(manifest.pkce).toBe(true);
    expect([searchParams.get('code_challenge'), searchParams.get('code_challenge_method')]).toEqual([
      'challenge-1',
      'S256',
    ]);
    expect(sent[0]).toMatchObject({ body: { value: { code: 'code-1', code_verifier: 'verifier-1' } } });
  });

  it('exchanges the code with the client as basic auth, then reads the company from its own host', async () => {
    const { http, sent } = fakeHttp([token, me]);
    const input = { redirectUri: 'https://a.test/cb', callbackParams: { code: 'code-1' }, attributes: {} };
    const got = await oauth().exchange(authContext(http), input);
    expect(sent[0]).toMatchObject({
      url: 'https://oauth.pipedrive.com/oauth/token',
      auth: { kind: 'basic', user: 'client-1', password: 'secret-1' },
      body: {
        kind: 'form',
        value: { grant_type: 'authorization_code', code: 'code-1', redirect_uri: 'https://a.test/cb' },
      },
    });
    expect(sent[1]).toMatchObject({
      url: 'https://example-co.pipedrive.com/api/v1/users/me',
      headers: { authorization: 'Bearer access-1' },
    });
    expect(got).toEqual({
      ok: true,
      value: {
        credentials: {
          kind: 'oauth',
          accessToken: 'access-1',
          accessTokenExpiresAt: '2026-01-01T00:59:59.000Z',
          refreshToken: 'refresh-1',
          scopes: ['base', 'deals:full'],
          attributes: { apiDomain: 'https://example-co.pipedrive.com' },
        },
        tenants: [{ tenantId: '5001', name: 'Example Co', attributes: {} }],
      },
    });
  });

  it.each(['base deals:full leads:full', 'base,deals:full,leads:full', 'base, deals:full, leads:full'])(
    'keeps each granted scope on its own for the answer "%s"',
    async (scope) => {
      const { http } = fakeHttp([{ ...token, scope }]);
      const old = { kind: 'oauth', accessToken: 'access-1', refreshToken: 'refresh-1', attributes: {} } as const;
      const got = await oauth().refresh(authContext(http), old);
      expect(got.ok && got.value).toMatchObject({ scopes: ['base', 'deals:full', 'leads:full'] });
    },
  );

  it('refreshes with the refresh token and keeps the company host', async () => {
    const { http, sent } = fakeHttp([{ ...token, access_token: 'access-2' }]);
    const old = {
      kind: 'oauth',
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      attributes: { apiDomain: 'https://example-co.pipedrive.com' },
    } as const;
    const got = await oauth().refresh(authContext(http), old);
    expect(sent[0]?.body).toEqual({ kind: 'form', value: { grant_type: 'refresh_token', refresh_token: 'refresh-1' } });
    expect(got.ok && got.value).toMatchObject({
      accessToken: 'access-2',
      attributes: { apiDomain: 'https://example-co.pipedrive.com' },
    });
  });

  it('asks for a new sign-in when there is no refresh token', async () => {
    const { http } = fakeHttp([]);
    const old = { kind: 'api_key', apiKey: 'key-1', attributes: {} } as const;
    const got = await oauth().refresh(authContext(http), old);
    expect(got.ok || got.error.code).toBe('auth_required');
  });

  it('checks an API token on the shared host with the x-api-token header', async () => {
    const { http, sent } = fakeHttp([me]);
    const got = await authFor({}).verifyApiKey?.(authContext(http), { apiKey: 'key-1', attributes: {} });
    expect(sent[0]).toMatchObject({
      url: 'https://api.pipedrive.com/v1/users/me',
      headers: { 'x-api-token': 'key-1' },
    });
    expect(got).toEqual({
      ok: true,
      value: {
        credentials: { kind: 'api_key', apiKey: 'key-1', attributes: {} },
        tenants: [{ tenantId: '5001', name: 'Example Co', attributes: {} }],
      },
    });
  });

  it('puts each kind of credentials on a request in its own header', () => {
    const { apply } = authFor({});
    expect(apply({ kind: 'oauth', accessToken: 'a', attributes: {} })).toEqual({
      headers: { authorization: 'Bearer a' },
    });
    expect(apply({ kind: 'api_key', apiKey: 'k', attributes: {} })).toEqual({ headers: { 'x-api-token': 'k' } });
  });

  it('revokes the refresh token with the client as basic auth', async () => {
    const { http, sent } = fakeHttp([{}]);
    const old = { kind: 'oauth', accessToken: 'access-1', refreshToken: 'refresh-1', attributes: {} } as const;
    expect(await oauth().revoke(authContext(http), old)).toEqual({ ok: true, value: undefined });
    expect(sent).toMatchObject([
      {
        method: 'POST',
        url: 'https://oauth.pipedrive.com/oauth/revoke',
        auth: { kind: 'basic', user: 'client-1', password: 'secret-1' },
        body: { kind: 'form', value: { token: 'refresh-1', token_type_hint: 'refresh_token' } },
      },
    ]);
  });

  it('passes on a refusal to revoke', async () => {
    const refused = fail('unavailable', 'Down.');
    const http = { json: async () => Promise.resolve(refused), text: async () => Promise.resolve(refused) };
    const old = { kind: 'oauth', accessToken: 'access-1', refreshToken: 'refresh-1', attributes: {} } as const;
    expect(await oauth().revoke(authContext(http), old)).toEqual(refused);
  });

  it('cannot revoke an API token', async () => {
    const { http, sent } = fakeHttp([]);
    const got = await oauth().revoke(authContext(http), { kind: 'api_key', apiKey: 'key-1', attributes: {} });
    expect(got.ok || got.error.code).toBe('unsupported');
    expect(sent).toEqual([]);
  });

  it('offers only API tokens without the client id', () => {
    expect(Object.keys(authFor({})).toSorted()).toEqual(['apply', 'verifyApiKey']);
  });
});

describe('setup', () => {
  it('asks nothing for OAuth', () => {
    expect(setupFor(client).inputs()).toEqual([]);
    expect(setupFor(client).plan({})).toEqual({ ok: true, value: { kind: 'authorization_code', attributes: {} } });
  });

  it('asks for the API token without OAuth, and refuses a blank one', () => {
    const setup = setupFor({});
    expect(setup.inputs().map(({ key }) => key)).toEqual(['apiToken']);
    expect(setup.plan({ apiToken: ' key-1 ' })).toEqual({
      ok: true,
      value: { kind: 'api_key', apiKey: 'key-1', attributes: {} },
    });
    const blank = setup.plan({ apiToken: ' ' });
    expect(blank.ok || blank.error.code).toBe('validation_failed');
  });
});

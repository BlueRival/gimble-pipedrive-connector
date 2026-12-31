import { describe, expect, it } from 'vitest';
import { FieldDefinition, FieldKey, Instant, RemoteId } from '@gimble/core';
import { type CallContext, type FieldCache, TenantSettings } from '@gimble/core/connector';
import { organizations } from '../../src/organization.js';
import { callContext, fakeHttp } from './http.js';

const color = 'c'.repeat(40);
const size = 's'.repeat(40);
const definition = (key: string) =>
  FieldDefinition.parse({
    objectType: 'organization',
    key,
    label: key,
    type: 'text',
    custom: true,
    required: false,
    readOnly: false,
  });
const cache: FieldCache = {
  definitions: async () => ({ ok: true, value: [definition(color), definition(size)] }),
  settings: async () => ({ ok: true, value: TenantSettings.parse({}) }),
};
const organization = (id: number, changes: object = {}) => ({
  id,
  name: `Example ${id}`,
  owner_id: 1,
  add_time: '2026-01-01T00:00:00Z',
  update_time: '2026-01-02T00:00:00Z',
  custom_fields: { [color]: 'Blue', [size]: 'Large' },
  ...changes,
});
const page = (items: readonly object[], next: string | null = null) => ({
  success: true,
  data: items,
  additional_data: { next_cursor: next },
});
const context = (bodies: readonly object[]) => {
  const { http, sent } = fakeHttp(bodies);
  return { ctx: callContext(http, cache), sent };
};
const base = 'https://api.pipedrive.com/api/v2/organizations';

describe('organizations: reading', () => {
  it('reads one organization from version 2', async () => {
    const { ctx, sent } = context([{ success: true, data: organization(1) }]);
    const got = await organizations.get?.(ctx, RemoteId.parse('1'), {});
    expect(sent[0]).toMatchObject({ method: 'GET', url: `${base}/1`, operation: 'organization.get', retrySafe: true });
    expect(got?.ok && got.value).toMatchObject({
      id: '1',
      name: 'Example 1',
      customFields: { [color]: { value: 'Blue' } },
    });
  });

  it('answers not found for an id that is not a number, without a call', async () => {
    const { ctx, sent } = context([]);
    const got = await organizations.get?.(ctx, RemoteId.parse('abc'), {});
    expect(got).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(sent).toEqual([]);
  });

  it('returns only the custom fields asked for', async () => {
    const { ctx } = context([{ success: true, data: organization(1) }]);
    const got = await organizations.get?.(ctx, RemoteId.parse('1'), { fields: [FieldKey.parse(size)] });
    expect(got?.ok && Object.keys(got.value.customFields)).toEqual([size]);
  });

  it('lists by id, up to 500 a page, and passes the page marker on', async () => {
    const { ctx, sent } = context([page([organization(1), organization(2)], 'next-1')]);
    const got = await organizations.list?.(ctx, { pageSize: 1000, cursor: 'here' });
    expect(sent[0]?.url).toBe(base);
    expect(sent[0]?.query).toEqual({ limit: '500', sort_by: 'id', sort_direction: 'asc', cursor: 'here' });
    expect(got?.ok && got.value).toMatchObject({ items: [{ id: '1' }, { id: '2' }], nextCursor: 'next-1' });
  });

  it('lists changes oldest first from the whole second, and drops what changed before the time asked', async () => {
    const before = organization(1, { update_time: '2026-03-01T10:20:00Z' });
    const after = organization(2, { update_time: '2026-03-01T10:20:01Z' });
    const { ctx, sent } = context([page([before, after])]);
    const got = await organizations.list?.(ctx, { modifiedSince: Instant.parse('2026-03-01T10:20:00.500Z') });
    expect(sent[0]?.query).toEqual({
      limit: '100',
      sort_by: 'update_time',
      sort_direction: 'asc',
      updated_since: '2026-03-01T10:20:00Z',
    });
    expect(got?.ok && got.value.items.map(({ id }) => id)).toEqual(['2']);
    expect(got?.ok && got.value.nextCursor).toBeUndefined();
  });
});

describe('organizations: writing', () => {
  it('creates with a POST that is not retried, and reads back the organization', async () => {
    const { ctx, sent } = context([{ success: true, data: organization(9, { name: 'Example Co' }) }]);
    const got = await organizations.create?.(ctx, {
      name: 'Example Co',
      customFields: { [color]: { type: 'text' as const, value: 'Red' } },
    });
    expect(sent[0]).toMatchObject({ method: 'POST', url: base, operation: 'organization.create', retrySafe: false });
    expect(sent[0]?.body).toEqual({ kind: 'json', value: { name: 'Example Co', custom_fields: { [color]: 'Red' } } });
    expect(got?.ok && got.value.id).toBe('9');
  });

  it('keeps a domain as the website, and refuses a domain that differs from the website', async () => {
    const { ctx, sent } = context([
      { success: true, data: { ...organization(9), website: 'https://www.example.com' } },
    ]);
    const got = await organizations.create?.(ctx, { name: 'Example Co', domain: 'www.example.com' });
    expect(sent[0]?.body).toEqual({ kind: 'json', value: { name: 'Example Co', website: 'example.com' } });
    expect(got?.ok && got.value.domain).toBe('example.com');
    const other = { name: 'Example Co', domain: 'example.com', website: 'https://other.example.com' };
    expect(await organizations.create?.(ctx, other)).toMatchObject({ error: { issues: [{ path: 'domain' }] } });
    expect(sent).toHaveLength(1);
  });

  it('updates with a PATCH that clears the fields named', async () => {
    const { ctx, sent } = context([{ success: true, data: organization(4) }]);
    const changes = { employeeCount: 12 };
    const got = await organizations.update?.(ctx, RemoteId.parse('4'), { changes, options: { clear: ['website'] } });
    expect(sent[0]).toMatchObject({ method: 'PATCH', url: `${base}/4`, operation: 'organization.update' });
    expect(sent[0]?.body).toEqual({ kind: 'json', value: { website: '', employee_count: 12 } });
    expect(got?.ok).toBe(true);
  });

  it('refuses a write Pipedrive cannot take, without a call', async () => {
    const { ctx, sent } = context([]);
    const got = await organizations.update?.(ctx, RemoteId.parse('4'), {
      changes: { ownerId: RemoteId.parse('x') },
      options: {},
    });
    expect(got).toMatchObject({ ok: false, error: { code: 'validation_failed' } });
    expect(sent).toEqual([]);
  });

  it('deletes with a DELETE', async () => {
    const { ctx, sent } = context([{ success: true, data: { id: 4 } }]);
    const got = await organizations.delete?.(ctx, RemoteId.parse('4'), {});
    expect(sent[0]).toMatchObject({ method: 'DELETE', url: `${base}/4`, operation: 'organization.delete' });
    expect(got).toEqual({ ok: true, value: undefined });
  });
});

describe('organizations: search', () => {
  const hit = (id: number, name: string) => ({ result_score: 1, item: { id, type: 'organization', name } });

  it('searches names exactly, then reads the organizations whose name matches', async () => {
    const found = {
      success: true,
      data: { items: [hit(1, ' Example Co '), hit(2, 'example co'), hit(3, 'Example Co Ltd')] },
    };
    const { ctx, sent } = context([{ ...found, additional_data: { next_cursor: 'more' } }, page([organization(1)])]);
    const got = await organizations.search?.(ctx, { field: 'name', value: 'Example Co', pageSize: 150 });
    expect(sent[0]).toMatchObject({ url: `${base}/search`, operation: 'organization.search' });
    expect(sent[0]?.query).toEqual({ term: 'Example Co', fields: 'name', exact_match: 'true', limit: '100' });
    expect(sent[1]?.query).toEqual({ ids: '1' });
    expect(got?.ok && got.value).toMatchObject({ items: [{ id: '1' }], nextCursor: 'more' });
  });

  it('makes one call when nothing matches, and refuses fields it cannot search', async () => {
    const { ctx, sent } = context([{ success: true, data: { items: [] } }]);
    const got = await organizations.search?.(ctx, { field: 'name', value: 'Nobody', cursor: 'c1' });
    expect(sent.length).toBe(1);
    expect(sent[0]?.query).toMatchObject({ cursor: 'c1' });
    expect(got).toEqual({ ok: true, value: { items: [] } });
    const domain = await organizations.search?.(ctx, { field: 'domain', value: 'example.com' });
    expect(domain).toMatchObject({ ok: false, error: { code: 'unsupported' } });
  });
});

describe('organizations: failures', () => {
  const id = RemoteId.parse('4');
  const calls = {
    list: (ctx: CallContext) => organizations.list?.(ctx, {}),
    get: (ctx: CallContext) => organizations.get?.(ctx, id, {}),
    create: (ctx: CallContext) => organizations.create?.(ctx, { name: 'Example Co' }),
    update: (ctx: CallContext) => organizations.update?.(ctx, id, { changes: {}, options: {} }),
    search: (ctx: CallContext) => organizations.search?.(ctx, { field: 'name', value: 'Example Co' }),
  };
  const found = { success: true, data: { items: [{ item: { id: 4, name: 'Example Co' } }] } };
  const broken = (part: 'definitions' | 'settings'): FieldCache => ({
    ...cache,
    [part]: async () => ({ ok: false, error: { code: 'unavailable', message: 'down', retryable: true } }),
  });

  it.each(Object.entries(calls))('passes on a field cache failure in %s', async (_name, call) => {
    for (const part of ['definitions', 'settings'] as const) {
      const { http } = fakeHttp([found]);
      const got = await call(callContext(http, broken(part)));
      expect(got).toMatchObject({ ok: false, error: { code: 'unavailable' } });
    }
  });

  it.each(Object.entries(calls))('passes on a response it cannot read in %s', async (_name, call) => {
    const { http } = fakeHttp([]);
    expect(await call(callContext(http, cache))).toMatchObject({ ok: false, error: { code: 'response_invalid' } });
  });

  it('passes on a failed read of the organizations a search found', async () => {
    const { http, sent } = fakeHttp([found]);
    const got = await calls.search(callContext(http, cache));
    expect(sent.length).toBe(2);
    expect(got).toMatchObject({ ok: false, error: { code: 'response_invalid' } });
  });

  it('answers not found for an update or delete of an id that is not a number, without a call', async () => {
    const { ctx, sent } = context([]);
    const other = RemoteId.parse('abc');
    const updated = await organizations.update?.(ctx, other, { changes: {}, options: {} });
    const deleted = await organizations.delete?.(ctx, other, {});
    expect([updated, deleted]).toMatchObject([
      { ok: false, error: { code: 'not_found' } },
      { ok: false, error: { code: 'not_found' } },
    ]);
    expect(sent).toEqual([]);
  });

  it('reads a page with no data as empty', async () => {
    const { ctx } = context([{ success: true, data: null, additional_data: null }]);
    expect(await organizations.list?.(ctx, {})).toEqual({ ok: true, value: { items: [] } });
    const searched = context([
      { success: true, data: null },
      { success: true, data: null },
    ]);
    const got = await organizations.search?.(searched.ctx, { field: 'name', value: 'Example Co' });
    expect(got).toEqual({ ok: true, value: { items: [] } });
  });
});

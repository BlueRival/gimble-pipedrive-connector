import { describe, expect, it } from 'vitest';
import { leads } from '../../src/lead.js';
import { callContext, fakeHttp } from './http.js';

const v1 = 'https://api.pipedrive.com/v1';
const v2 = 'https://api.pipedrive.com/api/v2';
const email = 'ada@example.com';

const lead = (id: string) => ({
  id,
  title: 'Big Order',
  person_id: 601,
  is_archived: false,
  add_time: '2026-01-02T03:04:05.000Z',
});
const people = (hits: readonly object[], next: string | null = null) => ({
  success: true,
  data: { items: hits.map((item) => ({ item })) },
  additional_data: { next_cursor: next },
});
const found = { id: 601, name: 'Ada', emails: [email], phones: ['+1 555 010 0100'] };
const page = (ids: readonly string[], next?: number) => ({
  success: true,
  data: ids.map(lead),
  additional_data: { pagination: { more_items_in_collection: next !== undefined, next_start: next } },
});
const persons = { success: true, data: [{ id: 601, name: 'Ada' }], additional_data: { next_cursor: null } };
const search = async (cursor: string | undefined, ...bodies: readonly object[]) => {
  const { http, sent } = fakeHttp(bodies);
  const query = { field: 'email', value: email, ...(cursor === undefined ? {} : { cursor }) } as const;
  return { got: await leads.search?.(callContext(http), query), sent };
};

describe('leads: search by email or phone', () => {
  it.each([
    ['email', 'ADA@example.com'],
    ['phone', '+1 (555) 010-0100'],
  ] as const)('finds the person by %s, then the leads of the person', async (field, value) => {
    const { http, sent } = fakeHttp([people([found]), page(['a']), persons]);
    const got = await leads.search?.(callContext(http), { field, value, pageSize: 5 });
    expect(got?.ok && got.value.items.map(({ id }) => id)).toEqual(['a']);
    expect(sent.map(({ url }) => url)).toEqual([`${v2}/persons/search`, `${v1}/leads`, `${v2}/persons`]);
    expect(sent[0]?.query).toMatchObject({ term: value, fields: field, exact_match: 'true', limit: '1' });
    expect(sent[1]?.query).toMatchObject({ person_id: '601', start: '0', limit: '5', converted: 'true' });
  });

  it('goes on through the leads, the archived leads and the next person', async () => {
    const first = await search(undefined, people([found], 'p2'), page(['a'], 100), persons);
    expect(first.got).toMatchObject({ ok: true, value: { nextCursor: '100|' } });
    const second = await search('100|', people([found], 'p2'), page(['b']), persons);
    expect(second.sent[1]?.query).toMatchObject({ start: '100' });
    expect(second.got).toMatchObject({ ok: true, value: { nextCursor: 'archived:|' } });
    const third = await search('archived:|', people([found], 'p2'), page(['c']), persons);
    expect(third.sent[1]).toMatchObject({ url: `${v1}/leads/archived`, query: { person_id: '601' } });
    expect(third.got).toMatchObject({ ok: true, value: { nextCursor: '|p2' } });
    const last = await search('archived:|p2', people([found]), page([]));
    expect(last.sent[0]?.query).toMatchObject({ cursor: 'p2' });
    expect(last.got).toEqual({ ok: true, value: { items: [] } });
  });

  it('passes over a person that does not hold the value, and ends when there is nobody', async () => {
    const other = await search(undefined, people([{ ...found, emails: ['ada@example.org'] }], 'p2'));
    expect(other.got).toEqual({ ok: true, value: { items: [], nextCursor: '|p2' } });
    expect((await search(undefined, people([]))).got).toEqual({ ok: true, value: { items: [] } });
  });

  it('refuses a cursor it did not give, without a call, and passes on a failure', async () => {
    const { got, sent } = await search('x');
    expect(got).toMatchObject({ ok: false, error: { code: 'validation_failed' } });
    expect(sent).toEqual([]);
    const failed = { ok: false, error: { code: 'response_invalid' } };
    expect((await search(undefined, { data: 'x' })).got).toMatchObject(failed);
    expect((await search(undefined, people([found]), { data: 'x' })).got).toMatchObject(failed);
  });
});

import { Instant } from '@gimble/core';
import type { HttpClient } from '@gimble/core/connector';
import { describe, expect, it } from 'vitest';
import { calls, meetings, tasks } from '../../src/activity.js';
import { organizations } from '../../src/organization.js';
import { contacts } from '../../src/contact.js';
import { notes } from '../../src/note.js';
import { callContext, fakeHttp } from './http.js';

const since = Instant.parse('2026-01-02T03:04:05.678Z');
const recent = (item: string, id: number, data: object = {}) => ({
  item,
  id,
  data: { id, active_flag: false, update_time: '2026-01-02 03:04:06', ...data },
});
const page = (data: readonly object[] | null, last: string | null = null, next?: number) => ({
  success: true,
  data,
  additional_data: {
    last_timestamp_on_page: last,
    pagination: { start: 0, limit: 500, more_items_in_collection: next !== undefined, next_start: next },
  },
});
const run = (...bodies: readonly object[]) => {
  const { http, sent } = fakeHttp(bodies);
  return { ctx: callContext(http), sent };
};

describe('listDeleted', () => {
  it.each([
    ['person', contacts],
    ['organization', organizations],
    ['note', notes],
  ])('gives the deleted records of the kind %s, from the start of the second asked for', async (item, handler) => {
    const { ctx, sent } = run(page([recent(item, 31), recent(item, 32, { active_flag: true })]));
    const got = await handler.listDeleted?.(ctx, { since });
    expect(sent[0]).toMatchObject({
      url: 'https://api.pipedrive.com/v1/recents',
      query: { items: item, since_timestamp: '2026-01-02 03:04:04', start: '0', limit: '500' },
    });
    expect(got).toEqual({ ok: true, value: { items: [{ id: '31', deletedAt: '2026-01-02T03:04:06.000Z' }] } });
  });

  it.each([
    ['task', tasks, '41'],
    ['call', calls, '42'],
    ['meeting', meetings, '43'],
  ])('tells a deleted %s from the other activities by its type', async (_, handler, id) => {
    const listed = [
      recent('activity', 41, { type: 'email' }),
      recent('activity', 42, { type: 'call' }),
      recent('activity', 43, { type: 'meeting' }),
    ];
    const got = await handler.listDeleted?.(run(page(listed)).ctx, { since });
    expect(got?.ok && got.value.items.map((each) => each.id)).toEqual([id]);
  });

  /** Follows the cursors of as many pages as there are bodies, and gives the requests. */
  async function paged(...bodies: readonly object[]) {
    const { ctx, sent } = run(...bodies);
    let cursor: { readonly cursor?: string } = {};
    for (let left = bodies.length; left > 0; left -= 1) {
      const got = await notes.listDeleted?.(ctx, { since, ...cursor });
      cursor = got?.ok && got.value.nextCursor !== undefined ? { cursor: got.value.nextCursor } : {};
    }
    return { cursor, places: sent.map(({ query }) => [query?.['since_timestamp'], query?.['start']]) };
  }

  it('goes on from the last second of a page, which the next page holds again', async () => {
    const { cursor, places } = await paged(page([recent('note', 31)], '2026-01-02 04:00:00', 500), page(null));
    expect(places[1]).toEqual(['2026-01-02 03:59:59', '0']);
    expect(cursor).toEqual({});
  });

  it.each([['2026-01-02 03:04:05'], [null]])(
    'goes on by offset when a page does not get past its second (%s)',
    async (last) => {
      const { places } = await paged(page([], last, 500), page([], last, 1000), page(null));
      expect(places).toEqual(['0', '500', '1000'].map((start) => ['2026-01-02 03:04:04', start]));
    },
  );

  it('refuses a cursor it did not give, without a call, and passes on a failure', async () => {
    const { ctx, sent } = run();
    const foreign = await notes.listDeleted?.(ctx, { since, cursor: 'x' });
    expect(foreign).toMatchObject({ ok: false, error: { code: 'validation_failed' } });
    expect(sent).toEqual([]);
    const down = { ok: false, error: { code: 'unavailable', message: 'down', retryable: true } } as const;
    const failing = callContext({ json: async () => down, text: async () => down } satisfies HttpClient);
    expect(await notes.listDeleted?.(failing, { since })).toEqual(down);
  });
});

// The deleted contacts, organizations, activities and notes, from the list of recent changes. Written from:
// https://developers.pipedrive.com/docs/api/v1/openapi.yaml (GET /recents: since_timestamp "in UTC. Format: YYYY-MM-DD
// HH:MM:SS", items, start, limit, last_timestamp_on_page; the scope recents:read or search:read)
// Seen in an account on 2026-12-28: the list holds deleted records too, with `active_flag` false, and `update_time` is
// the moment of the delete. It leaves out the second of `since_timestamp` itself, and reaches one month back. A record
// merged into another is listed as deleted, without the other's id.
import { DeletedRecord, type Page, RemoteId } from '@gimble/core';
import type { CallContext, DeletedQuery, Outcome } from '@gimble/core/connector';
import { z } from 'zod';
import { classify } from './classify.js';
import { entry } from './map/record.js';
import { v1Instant } from './map/time.js';
import { foreignCursor, nextStart, v1Request } from './v1.js';
import { OffsetPages } from './vendor/value.js';

/** The days in the shortest month: the list of recent changes reaches one month back. */
export const recentDays = 28;

const pageSize = '500';

const Recent = z.looseObject({
  id: z.number().int(),
  data: z.looseObject({
    active_flag: z.boolean().nullish(),
    type: z.string().nullish(),
    update_time: z.string().nullish(),
  }),
});
type Recent = z.infer<typeof Recent>;

const Recents = z.looseObject({
  data: z.array(Recent).nullable(),
  additional_data: z.intersection(
    OffsetPages,
    z.looseObject({ last_timestamp_on_page: z.string().nullish() }).nullish(),
  ),
});

/** What to list: the kind of item, and which activities belong to the object. */
interface Kind {
  readonly item: 'person' | 'organization' | 'activity' | 'note';
  readonly ofType?: (type: string | null | undefined) => boolean;
}

/** The second before a time, as the vendor writes it: a list from there holds everything since the time. */
function secondBefore(time: string): string {
  const before = new Date(Math.floor(Date.parse(time) / 1000) * 1000 - 1000);
  return before.toISOString().slice(0, 19).replace('T', ' ');
}

/** A place in the list: a time to list from, and how many records after it to pass over. */
const place = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\+(\d+)$/;

/**
 * Where the next page starts. A record that changes moves to the end of the list, so an offset would pass over one that
 * moved up. The next page starts at the last second of this one instead, and lists that second again. An offset is used
 * only when a whole page is of one second.
 */
function nextPlace(from: string, pages: z.infer<typeof Recents>['additional_data']): string | undefined {
  const start = nextStart(pages);
  if (start === undefined) return undefined;
  const last = v1Instant(pages?.last_timestamp_on_page);
  const later = last === undefined ? from : secondBefore(last);
  return later > from ? `${later}+0` : `${from}+${start}`;
}

/** The `listDeleted` of one kind of record. */
export const deletedOf =
  ({ item, ofType = () => true }: Kind) =>
  async (ctx: CallContext, { since, cursor }: DeletedQuery): Promise<Outcome<Page<DeletedRecord>>> => {
    const [, from, start] = place.exec(cursor ?? `${secondBefore(since)}+0`) ?? [];
    if (from === undefined || start === undefined) return foreignCursor();
    const query = { items: item, since_timestamp: from, start, limit: pageSize };
    const got = await ctx.http.json({ ...v1Request(ctx, `${item}.list_deleted`, 'recents'), query }, Recents, classify);
    if (!got.ok) return got;
    const { data, additional_data: pages } = got.value.value;
    const gone = ({ data: { active_flag: active, type } }: Recent) => active === false && ofType(type);
    const items = (data ?? [])
      .filter(gone)
      .map(({ id, data: { update_time: time } }) =>
        DeletedRecord.parse({ id: RemoteId.parse(String(id)), ...entry('deletedAt', v1Instant(time)) }),
      );
    return { ok: true, value: { items, ...entry('nextCursor', nextPlace(from, pages)) } };
  };

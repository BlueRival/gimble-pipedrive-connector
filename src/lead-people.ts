// The search of leads by email or phone. Pipedrive keeps both on the person of a lead, and its search of leads covers
// neither, so this finds the persons first and then lists the leads of each.
import type { Lead, Page, SearchQuery } from '@gimble/server';
import type { CallContext, Outcome } from '@gimble/server/connector';
import { bothLists, type PageOf } from './archive.js';
import { leadPage } from './lead-page.js';
import { entry } from './map/record.js';
import { personsMatching } from './person-search.js';
import { viewOf } from './records.js';
import { foreignCursor } from './v1.js';

/** The place among the leads of a person, then the vendor cursor that finds the person. Both are empty at the start. */
const place = /^(\d+|archived:\d*|)\|(.*)$/;

const filled = (value: string) => (value === '' ? undefined : value);

/** One page of the leads of a person, the archived ones last. The search by title finds those too. */
async function leadsOfPerson(
  ctx: CallContext,
  { pageSize }: SearchQuery,
  { person, cursor }: { readonly person: string; readonly cursor: string | undefined },
): Promise<Outcome<Page<Lead>>> {
  const view = await viewOf(ctx, 'lead');
  if (!view.ok) return view;
  const asked = { query: { ...entry('pageSize', pageSize) }, view: view.value, person };
  const read: PageOf<Lead> = (archived, from) => leadPage(ctx, asked, [archived, from]);
  return bothLists(read, cursor, true);
}

type NextPage = Pick<Page<Lead>, 'nextCursor'>;

/** One page of the leads of the person that `from` finds, when that person holds the value. */
async function pageFrom(
  ctx: CallContext,
  { query, field }: { readonly query: SearchQuery; readonly field: 'email' | 'phone' },
  { lead, from }: { readonly lead: string; readonly from: string },
): Promise<Outcome<Page<Lead>>> {
  const asked = { field, value: query.value, pageSize: 1, ...entry('cursor', filled(from)) };
  const found = await personsMatching(ctx, asked, { field, operation: 'lead.search' });
  if (!found.ok) return found;
  const { ids, next } = found.value;
  const nextPerson: NextPage = next.nextCursor === undefined ? {} : { nextCursor: `|${next.nextCursor}` };
  const [person] = ids;
  if (person === undefined) return { ok: true, value: { items: [], ...nextPerson } };
  const page = await leadsOfPerson(ctx, query, { person, cursor: filled(lead) });
  if (!page.ok) return page;
  const { items, nextCursor } = page.value;
  return {
    ok: true,
    value: { items, ...(nextCursor === undefined ? nextPerson : { nextCursor: `${nextCursor}|${from}` }) },
  };
}

/** Each page holds leads of one person at most, so a cursor needs to name only one place. */
export function searchPeople(
  ctx: CallContext,
  query: SearchQuery,
  field: 'email' | 'phone',
): Promise<Outcome<Page<Lead>>> {
  const [, lead, from] = place.exec(query.cursor ?? '|') ?? [];
  if (lead === undefined || from === undefined) return Promise.resolve(foreignCursor());
  return pageFrom(ctx, { query, field }, { lead, from });
}

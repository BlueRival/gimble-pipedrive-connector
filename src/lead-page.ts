// One page of leads. Written from:
// https://developers.pipedrive.com/docs/api/v1/openapi.yaml (GET /leads: "not archived leads", start, limit, sort
// "field_name_1 ASC", updated_since, person_id, converted "When set to true, also returns converted leads"; GET
// /leads/archived: the same parameters)
import type { Lead, ListQuery, Page } from '@gimble/server';
import type { CallContext, Outcome } from '@gimble/server/connector';
import { classify } from './classify.js';
import { leadsOf, maxLeads } from './lead-read.js';
import { entry, type View } from './map/record.js';
import { changedSince, reader } from './records.js';
import { nextStart, offsetQuery, v1Request } from './v1.js';
import { LeadPage } from './vendor/lead.js';

interface PageAsked {
  readonly query: ListQuery;
  readonly view: View;
  /** Only the leads of this person. */
  readonly person?: string;
}

/** One page of the leads that are archived or not, converted ones included. */
export async function leadPage(
  ctx: CallContext,
  { query, view, person }: PageAsked,
  [archived, cursor]: readonly [boolean, string | undefined],
): Promise<Outcome<Page<Lead>>> {
  const { cursor: _, ...rest } = query;
  const asked = { ...rest, pageSize: Math.min(query.pageSize ?? maxLeads, maxLeads), ...entry('cursor', cursor) };
  const sent = {
    ...v1Request(ctx, 'lead.list', archived ? 'leads/archived' : 'leads'),
    query: { ...offsetQuery(asked), converted: 'true', ...entry('person_id', person) },
  };
  const got = await ctx.http.json(sent, LeadPage, classify);
  if (!got.ok) return got;
  const { data, additional_data: more } = got.value.value;
  const leads = await leadsOf(ctx, data ?? [], view);
  if (!leads.ok) return leads;
  const items = leads.value.map(reader((lead: Lead) => lead, view, query.fields));
  return {
    ok: true,
    value: { items: items.filter(changedSince(query.modifiedSince)), ...entry('nextCursor', nextStart(more)) },
  };
}

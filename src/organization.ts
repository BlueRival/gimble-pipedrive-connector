// The organization handlers: Pipedrive organizations. Written from:
// https://developers.pipedrive.com/docs/api/v2/openapi.yaml (GET /organizations/search: "only full exact matches",
// "not case sensitive", limit up to 100)
import type { Organization, OrganizationCreate, OrganizationUpdate, Page, SearchQuery } from '@gimble/core';
import {
  type CallContext,
  fail,
  type FeatureOf,
  normalizeName,
  type ObjectHandler,
  type Outcome,
} from '@gimble/core/connector';
import { classify } from './classify.js';
import { deletedOf, recentDays } from './deleted.js';
import { createOnly, readOnly, readWrite, unreadable } from './features.js';
import { organizationOf, organizationSent } from './map/organization.js';
import { nextOf, recordHandlers, request } from './records.js';
import { VendorOrganization, OrganizationSearch } from './vendor/organization.js';

/** The most hits on one page of a search. */
const maxSearch = 100;

const handlers = recordHandlers<VendorOrganization, Organization, OrganizationUpdate>({
  objectType: 'organization',
  path: 'organizations',
  schema: VendorOrganization,
  read: organizationOf,
  sent: organizationSent,
});

/** Finds the ids of the organizations with exactly the name asked for. The vendor match ignores case; this does not. */
async function namesMatching(ctx: CallContext, { value, cursor, pageSize }: SearchQuery) {
  const query = {
    term: value,
    fields: 'name',
    exact_match: 'true',
    limit: String(Math.min(pageSize ?? maxSearch, maxSearch)),
    ...(cursor === undefined ? {} : { cursor }),
  };
  const sent = { ...request(ctx, 'organization.search', 'organizations/search'), query };
  const got = await ctx.http.json(sent, OrganizationSearch, classify);
  if (!got.ok) return got;
  const name = normalizeName(value);
  const items = got.value.value.data?.items ?? [];
  const ids = items.filter(({ item }) => normalizeName(item.name ?? '') === name).map(({ item }) => String(item.id));
  return { ok: true, value: { ids, next: nextOf(got.value.value.additional_data?.next_cursor) } } as const;
}

async function search(ctx: CallContext, query: SearchQuery): Promise<Outcome<Page<Organization>>> {
  if (query.field !== 'name') return fail('unsupported', 'This CRM searches organizations by name only.');
  const matched = await namesMatching(ctx, query);
  return matched.ok ? handlers.found(ctx, matched.value) : matched;
}

export const organizations: ObjectHandler<Organization, OrganizationCreate, OrganizationUpdate> = {
  list: handlers.list,
  get: (ctx, id, { fields }) => handlers.get(ctx, id, fields),
  create: handlers.create,
  update: (ctx, id, { changes, options }) => handlers.update(ctx, id, { changes, clear: options.clear ?? [] }),
  delete: (ctx, id) => handlers.remove(ctx, id),
  listDeleted: deletedOf({ item: 'organization' }),
  search,
};

/** What organizations support. */
export const organizationFeatures: FeatureOf<'organization'> = {
  types: [{ key: 'company', label: 'Company' }],
  modifiedSince: 'reliable',
  searchFields: ['name'],
  searchConsistency: 'eventual',
  customFields: true,
  optimisticConcurrency: false,
  deletion: 'recoverable',
  deletedWindowDays: recentDays,
  fields: {
    type: createOnly,
    name: { ...readWrite, requiredOnCreate: true, clearable: false },
    // Pipedrive has no field for the domain. It is read from the website and written to it.
    domain: { ...readWrite, writtenThrough: 'website' },
    website: readWrite,
    industry: readWrite,
    description: unreadable,
    employeeCount: { ...readWrite, clearable: false },
    annualRevenue: unreadable,
    parentOrganizationId: unreadable,
    ownerId: { ...readWrite, clearable: false },
    emails: unreadable,
    phones: unreadable,
    addresses: readWrite,
    status: readOnly,
  },
};

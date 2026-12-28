// The search of persons, for contacts and for the leads of a person. Written from:
// https://developers.pipedrive.com/docs/api/v2/openapi.yaml (GET /persons/search: fields email, phone and name,
// exact_match "not case sensitive", limit up to 100, cursor)
import type { SearchQuery } from '@gimble/server';
import { type CallContext, normalizeEmail, normalizeName, phoneDigits } from '@gimble/server/connector';
import { classify } from './classify.js';
import { nextOf, request } from './records.js';
import { type FoundPerson, PersonSearch } from './vendor/person.js';

/** The most hits on one page of a search. */
const maxSearch = 100;

/** Whether a hit holds exactly the value asked for, by the normalizer of its field. */
const matchers = {
  email: (value: string) => (hit: FoundPerson) =>
    (hit.emails ?? []).some((email) => normalizeEmail(email) === normalizeEmail(value)),
  phone: (value: string) => (hit: FoundPerson) =>
    (hit.phones ?? []).some((phone) => phoneDigits(phone) === phoneDigits(value)),
  name: (value: string) => (hit: FoundPerson) => normalizeName(hit.name ?? '') === normalizeName(value),
} as const;

interface Asked {
  readonly field: keyof typeof matchers;
  readonly operation: string;
}

/** Finds the ids of the persons that hold exactly the value asked for. The vendor match ignores case. */
export async function personsMatching(ctx: CallContext, query: SearchQuery, { field, operation }: Asked) {
  const { value, cursor, pageSize } = query;
  const sent = {
    ...request(ctx, operation, 'persons/search'),
    query: {
      term: value,
      fields: field,
      exact_match: 'true',
      limit: String(Math.min(pageSize ?? maxSearch, maxSearch)),
      ...(cursor === undefined ? {} : { cursor }),
    },
  };
  const got = await ctx.http.json(sent, PersonSearch, classify);
  if (!got.ok) return got;
  const matches = matchers[field](value);
  const items = got.value.value.data?.items ?? [];
  const ids = items.filter(({ item }) => matches(item)).map(({ item }) => String(item.id));
  return { ok: true, value: { ids, next: nextOf(got.value.value.additional_data?.next_cursor) } } as const;
}

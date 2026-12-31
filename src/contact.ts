// The contact handlers: Pipedrive persons. Written from:
// https://developers.pipedrive.com/docs/api/v2/openapi.yaml (contact sync for birthday, job_title and
// postal_address)
import type { Contact, ContactCreate, ContactUpdate, Page, SearchQuery } from '@gimble/core';
import { type CallContext, fail, type FeatureOf, type ObjectHandler, type Outcome } from '@gimble/core/connector';
import { deletedOf, recentDays } from './deleted.js';
import { readOnly, readWrite } from './features.js';
import { contactOf, newPersonSent, personSent } from './map/contact.js';
import { personsMatching } from './person-search.js';
import { recordHandlers } from './records.js';
import { Person } from './vendor/person.js';

const handlers = recordHandlers<Person, Contact, ContactUpdate>({
  objectType: 'contact',
  path: 'persons',
  schema: Person,
  read: contactOf,
  sent: personSent,
  sentNew: newPersonSent,
});

async function search(ctx: CallContext, query: SearchQuery): Promise<Outcome<Page<Contact>>> {
  if (query.field === 'domain') return fail('unsupported', 'This CRM searches contacts by email, phone or name.');
  const matched = await personsMatching(ctx, query, { field: query.field, operation: 'contact.search' });
  return matched.ok ? handlers.found(ctx, matched.value) : matched;
}

export const contacts: ObjectHandler<Contact, ContactCreate, ContactUpdate> = {
  list: handlers.list,
  get: (ctx, id, { fields }) => handlers.get(ctx, id, fields),
  create: handlers.create,
  update: (ctx, id, { changes, options }) => handlers.update(ctx, id, { changes, clear: options.clear ?? [] }),
  delete: (ctx, id) => handlers.remove(ctx, id),
  listDeleted: deletedOf({ item: 'person' }),
  search,
};

/**
 * What contacts support. Pipedrive takes a title, birthday or address only from accounts with contact sync turned on
 * and answers 403 to the others, so they are read and not written.
 */
export const contactFeatures: FeatureOf<'contact'> = {
  modifiedSince: 'reliable',
  searchFields: ['email', 'phone', 'name'],
  searchConsistency: 'eventual',
  customFields: true,
  optimisticConcurrency: false,
  deletion: 'recoverable',
  deletedWindowDays: recentDays,
  fields: {
    name: readOnly,
    firstName: { ...readWrite, clearable: false },
    lastName: { ...readWrite, clearable: false },
    title: readOnly,
    ownerId: { ...readWrite, clearable: false },
    organizationId: readWrite,
    birthday: readOnly,
    emails: { ...readWrite, clearable: false },
    phones: { ...readWrite, clearable: false },
    addresses: readOnly,
    status: readOnly,
  },
};

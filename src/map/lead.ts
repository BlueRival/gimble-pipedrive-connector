// How Pipedrive leads become unified leads and back, written from:
// https://developers.pipedrive.com/docs/api/v1/openapi.yaml (GET /leads/{id}: title, person_id, organization_id,
// deal_id, is_archived, origin; POST /leads: "A lead always has to be linked to a person or an organization or both";
// PATCH /leads/{id}: "Send null to unset a property"; custom fields "in the same format as with the Deals endpoints",
// which for money is the amount under the field code and the currency under `<code>_currency`). An account showed the
// rest on 2026-12-24: it takes the amount and the currency only together, and gives the choices of a `set` field as
// "47,48".
import { type CustomFieldChange, type CustomFieldWrite, type JsonObject, type Lead, RemoteId } from '@gimble/core';
import type { Outcome } from '@gimble/core/connector';
import type { VendorDeal } from '../vendor/deal.js';
import type { VendorOrganization } from '../vendor/organization.js';
import type { Person } from '../vendor/person.js';
import type { VendorLead } from '../vendor/lead.js';
import { type FieldValue, FieldValues } from '../vendor/value.js';
import { contactOf } from './contact.js';
import { entry, filled, invalid, joinParts, type Part, readCustom, remoteIdOf, type View } from './record.js';
import { v2Instant } from './time.js';
import { moneySent, writeValue } from './values.js';

/** The person, the organization and the deal a lead links to, when it links to them and they were found. */
export interface Linked {
  readonly person?: Person | undefined;
  readonly organization?: VendorOrganization | undefined;
  /** The deal the lead became. */
  readonly deal?: VendorDeal | undefined;
}

/** A lead id is a UUID. */
export const leadIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The key that holds the currency of a money field. */
const currencyKey = (key: string) => `${key}_currency`;

/** The choices of a multiple choice field, which a lead gives as one text of keys with commas between them. */
const choicesOf = (value: FieldValue): FieldValue =>
  typeof value === 'string' && value !== '' ? value.split(',') : value;

/** The custom field values of a lead, which sit at its top, in the shape the version 2 records nest them. */
function customOf(lead: VendorLead, view: View) {
  // Every value is caught, so a lead always parses.
  const values: FieldValues = FieldValues.parse(lead);
  const nested = view.definitions
    .filter(({ custom }) => custom)
    .map(({ key, type }): readonly [string, FieldValue | Readonly<Record<string, FieldValue>>] => {
      const value = values[key] ?? null;
      if (type === 'money') return [key, { value, currency: values[currencyKey(key)] ?? null }];
      return [key, type === 'multi_enum' ? choicesOf(value) : value];
    });
  return readCustom({ custom_fields: Object.fromEntries(nested) }, view);
}

/** What the person of a lead gives it: the names, the job title and the contact points. */
function personPart(person: Person | undefined, view: View) {
  if (person === undefined) return { personName: undefined, emails: [], phones: [], addresses: [] };
  const { firstName, lastName, title, emails, phones, addresses, name } = contactOf(person, {
    definitions: [],
    settings: view.settings,
  });
  return {
    personName: name,
    ...entry('firstName', firstName),
    ...entry('lastName', lastName),
    ...entry('title', title),
    emails,
    phones,
    addresses,
  };
}

/**
 * What a converted lead says it became: the deal, and the person and organization the deal kept. The deal is made when
 * the lead is converted (seen in an account on 2026-12-28).
 */
function convertedPart(lead: VendorLead, made: VendorDeal | undefined) {
  const deal = remoteIdOf(lead.deal_id);
  if (deal === undefined) return { converted: false };
  return {
    converted: true,
    ...entry('convertedAt', v2Instant(made?.add_time)),
    convertedDealId: deal,
    ...entry('convertedContactId', remoteIdOf(lead.person_id)),
    ...entry('convertedOrganizationId', remoteIdOf(lead.organization_id)),
  };
}

export function leadOf(lead: VendorLead, { person, organization, deal }: Linked, view: View): Lead {
  const { personName, ...fromPerson } = personPart(person, view);
  return {
    id: RemoteId.parse(lead.id),
    ...entry('createdAt', v2Instant(lead.add_time)),
    ...entry('updatedAt', v2Instant(lead.update_time)),
    customFields: customOf(lead, view),
    name: filled(lead.title) ?? filled(personName) ?? lead.id,
    ...fromPerson,
    ...entry('ownerId', remoteIdOf(lead.owner_id)),
    ...entry('organizationName', filled(organization?.name)),
    ...entry('website', filled(organization?.website)),
    ...entry('source', filled(lead.origin)),
    ...convertedPart(lead, deal),
    status: lead.is_archived === true ? 'archived' : 'active',
  };
}

/** One custom field of a write. Money has its currency beside it: the one of the account when none is given. */
function fieldSent(key: string, change: CustomFieldChange, { definitions, settings }: View): Part {
  if (change.type === 'money') {
    const { value, currency = settings.defaultCurrency } = moneySent(change.value);
    if (currency === undefined) return invalid(`customFields.${key}`, 'Give the currency of the amount.');
    return { ok: true, value: { [key]: value, [currencyKey(key)]: currency } };
  }
  const written = writeValue(change);
  if (!written.ok) return invalid(`customFields.${key}`, written.message);
  const isMoney = definitions.some((definition) => definition.key === key && definition.type === 'money');
  return { ok: true, value: { [key]: written.value, ...(isMoney ? { [currencyKey(key)]: null } : {}) } };
}

/** The custom fields of a write, at the top of the lead as Pipedrive takes them. */
export const leadCustomSent = (customFields: CustomFieldWrite | undefined, view: View): Outcome<JsonObject> =>
  joinParts(
    {},
    Object.entries(customFields ?? {}).map(([key, change]) => fieldSent(key, change, view)),
  );

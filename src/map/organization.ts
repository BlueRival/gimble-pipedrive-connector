// How Pipedrive organizations become unified organizations and back, written from:
// https://developers.pipedrive.com/docs/api/v2/openapi.yaml (GET, POST, PATCH /organizations/{id}: the fields, the
// address object, "To clear the address, send an empty object")
import type { Address, Organization, OrganizationUpdate, JsonObject } from '@gimble/core';
import { RemoteId } from '@gimble/core';
import { domainToWebsite, normalizeDomain, type Outcome } from '@gimble/core/connector';
import type { VendorOrganization } from '../vendor/organization.js';
import type { UnifiedFields } from './fields.js';
import {
  addressOf,
  clearedSent,
  customSent,
  entry,
  filled,
  idPart,
  idText,
  invalid,
  joinParts,
  type Part,
  readCustom,
  remoteIdOf,
  type View,
} from './record.js';
import { v2Instant } from './time.js';

/** The organization fields that back unified fields, by field code. */
export const organizationUnified: UnifiedFields = {
  id: 'id',
  name: 'name',
  website: 'website',
  industry: 'industry',
  employee_count: 'employeeCount',
  owner_id: 'ownerId',
  address: 'addresses',
  add_time: 'createdAt',
  update_time: 'updatedAt',
};

export function organizationOf(organization: VendorOrganization, view: View): Organization {
  const { id, name, industry, employee_count: employees, owner_id: owner } = organization;
  const website = filled(organization.website);
  return {
    type: 'company',
    id: RemoteId.parse(String(id)),
    ...entry('createdAt', v2Instant(organization.add_time)),
    ...entry('updatedAt', v2Instant(organization.update_time)),
    customFields: readCustom(organization, view),
    name: name ?? '',
    ...entry('website', website),
    ...entry('domain', website === undefined ? undefined : normalizeDomain(website) || undefined),
    ...entry('industry', industry === 0 ? undefined : idText(industry)),
    ...entry('employeeCount', employees ?? undefined),
    ...entry('ownerId', remoteIdOf(owner)),
    emails: [],
    phones: [],
    addresses: addressOf('other', organization.address),
    status: 'active',
  };
}

/** The parts of an address Pipedrive keeps, by unified address field. */
const addressParts = {
  line1: 'route',
  line2: 'subpremise',
  city: 'locality',
  region: 'admin_area_level_1',
  postalCode: 'postal_code',
  country: 'country',
} as const;

/** The address to send. Pipedrive takes the parts only with the full address in `value`, and `{}` clears it. */
function addressSent(addresses: readonly Address[] | undefined): Part {
  if (addresses === undefined) return { ok: true, value: {} };
  const [first, ...rest] = addresses;
  if (rest.length > 0) return invalid('addresses', 'This CRM keeps one address on an organization. Send at most one.');
  if (first === undefined) return { ok: true, value: { address: {} } };
  const parts = Object.entries(addressParts).flatMap(([field, key]) => {
    const value = Object.entries(first).find(([name]) => name === field)?.[1];
    return typeof value === 'string' && value !== '' ? [[key, value] as const] : [];
  });
  const text = [first.line1, first.line2, first.line3, first.city, first.region, first.postalCode, first.country];
  const value = text.filter((part) => part !== undefined && part !== '').join(', ');
  return { ok: true, value: { address: { value, ...Object.fromEntries(parts) } } };
}

/** Pipedrive refuses null for these. No industry has the id 0. */
const emptyOrganization = { address: {}, website: '', industry: 0 };

/** The body of a create or an update of an organization. */
export function organizationSent(
  given: OrganizationUpdate,
  _view: View,
  emptied: readonly string[],
): Outcome<JsonObject> {
  const written = domainToWebsite({ changes: given, clear: emptied });
  if (!written.ok) return written;
  const { changes, clear } = written.value;
  const { name, website, employeeCount } = changes;
  const plain = { ...entry('name', name), ...entry('website', website), ...entry('employee_count', employeeCount) };
  return joinParts(clearedSent(organizationUnified, clear, emptyOrganization), [
    { ok: true, value: plain },
    idPart('industry', 'industry', changes.industry),
    idPart('ownerId', 'owner_id', changes.ownerId),
    addressSent(changes.addresses),
    customSent(changes.customFields),
  ]);
}

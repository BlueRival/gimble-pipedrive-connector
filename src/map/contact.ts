// How Pipedrive persons become unified contacts and back, written from:
// https://developers.pipedrive.com/docs/api/v2/openapi.yaml (GET, POST, PATCH /persons/{id}: the fields; POST: "send
// both first_name and last_name", either "can be an empty string"; PATCH: "a part you leave out keeps its current
// value"; postal_address, birthday and job_title need contact sync, "otherwise the request returns 403")
import {
  type Contact,
  type ContactUpdate,
  type EmailAddress,
  type JsonObject,
  LocalDate,
  type PhoneNumber,
  RemoteId,
} from '@gimble/core';
import type { Outcome } from '@gimble/core/connector';
import type { ContactPoint, Person } from '../vendor/person.js';
import type { UnifiedFields } from './fields.js';
import {
  addressOf,
  clearedSent,
  customSent,
  entry,
  filled,
  idPart,
  joinParts,
  readCustom,
  remoteIdOf,
  type View,
} from './record.js';
import { v2Instant } from './time.js';

/** The person fields that back unified fields, by field code. */
export const contactUnified: UnifiedFields = {
  id: 'id',
  name: 'name',
  first_name: 'firstName',
  last_name: 'lastName',
  job_title: 'title',
  owner_id: 'ownerId',
  org_id: 'organizationId',
  birthday: 'birthday',
  emails: 'emails',
  phones: 'phones',
  postal_address: 'addresses',
  add_time: 'createdAt',
  update_time: 'updatedAt',
};

/**
 * The kinds by label. Any other label reads as `other`, and a kind is written with the first label it has. The docs
 * name only `work` and `home`; an account kept every label as it was sent (2026-12-24).
 */
const emailKinds: ReadonlyMap<string, EmailAddress['kind']> = new Map([
  ['work', 'work'],
  ['home', 'personal'],
  ['personal', 'personal'],
  ['other', 'other'],
]);
const phoneKinds: ReadonlyMap<string, PhoneNumber['kind']> = new Map([
  ['work', 'work'],
  ['home', 'home'],
  ['mobile', 'mobile'],
  ['fax', 'fax'],
  ['other', 'other'],
]);

/** The label a kind is written with. */
const labelOf = (kinds: ReadonlyMap<string, string>, kind: string) =>
  entry('label', [...kinds].find(([, given]) => given === kind)?.[0]);

/** The filled points, with only the first one marked primary kept primary. */
function pointsOf(points: readonly ContactPoint[] | null | undefined) {
  const kept = (points ?? []).flatMap(({ value, primary, label }) => {
    const text = filled(value);
    return text === undefined ? [] : [{ text: text.trim(), primary: primary === true, label: label ?? '' }];
  });
  const first = kept.findIndex(({ primary }) => primary);
  return kept.map((point, index) => ({ ...point, primary: index === first }));
}

const emailsOf = (points: Person['emails']): readonly EmailAddress[] =>
  pointsOf(points).map(({ text, primary, label }) => ({
    address: text,
    kind: emailKinds.get(label) ?? 'other',
    primary,
  }));

const phonesOf = (points: Person['phones']): readonly PhoneNumber[] =>
  pointsOf(points).map(({ text, primary, label }) => ({
    number: text,
    kind: phoneKinds.get(label) ?? 'other',
    primary,
  }));

const nameOf = ({ name, first_name: first, last_name: last }: Person) =>
  filled(name) ?? [filled(first), filled(last)].filter((part) => part !== undefined).join(' ');

export function contactOf(person: Person, view: View): Contact {
  const { id, owner_id: owner, org_id: organization, birthday } = person;
  return {
    id: RemoteId.parse(String(id)),
    ...entry('createdAt', v2Instant(person.add_time)),
    ...entry('updatedAt', v2Instant(person.update_time)),
    customFields: readCustom(person, view),
    name: nameOf(person),
    ...entry('firstName', filled(person.first_name)),
    ...entry('lastName', filled(person.last_name)),
    ...entry('title', filled(person.job_title)),
    ...entry('ownerId', remoteIdOf(owner)),
    ...entry('organizationId', remoteIdOf(organization)),
    ...entry('birthday', LocalDate.safeParse(birthday).data),
    emails: emailsOf(person.emails),
    phones: phonesOf(person.phones),
    addresses: addressOf('mailing', person.postal_address),
    status: 'active',
  };
}

/** The names and contact points of a person as Pipedrive takes them. Building them cannot fail. */
export function personFields({ firstName, lastName, emails, phones }: ContactUpdate): JsonObject {
  return {
    ...entry('first_name', firstName),
    ...entry('last_name', lastName),
    ...entry(
      'emails',
      emails?.map((email) => ({ value: email.address, primary: email.primary, ...labelOf(emailKinds, email.kind) })),
    ),
    ...entry(
      'phones',
      phones?.map((phone) => ({ value: phone.number, primary: phone.primary, ...labelOf(phoneKinds, phone.kind) })),
    ),
  };
}

/** The body of an update of a person. A name part left out keeps its current value. */
export function personSent(changes: ContactUpdate, _view: View, clear: readonly string[]): Outcome<JsonObject> {
  return joinParts(clearedSent(contactUnified, clear), [
    { ok: true, value: personFields(changes) },
    idPart('ownerId', 'owner_id', changes.ownerId),
    idPart('organizationId', 'org_id', changes.organizationId),
    customSent(changes.customFields),
  ]);
}

/** The body of a create of a person. Pipedrive takes the name parts only together, so a missing one is sent empty. */
export function newPersonSent(changes: ContactUpdate, view: View, clear: readonly string[]): Outcome<JsonObject> {
  return personSent({ firstName: '', lastName: '', ...changes }, view, clear);
}

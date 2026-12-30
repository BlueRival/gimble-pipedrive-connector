// How a call maps to and from a Pipedrive activity of type call. Written from:
// https://developers.pipedrive.com/docs/api/v2/openapi.yaml (GET, POST, PATCH /activities: due_date, due_time,
// duration "in H:MM format"; GET /activityFields)
// Seen in an account on 2026-12-30: `outcome` is the id of an option of the field of that name, null takes it off, and
// an unknown id is refused with 400.
import type { Call, CallUpdate, JsonObject } from '@gimble/core';
import type { Outcome } from '@gimble/core/connector';
import type { VendorActivity } from '../vendor/activity.js';
import {
  activityCleared,
  type Edit,
  activitySent,
  activityUnified,
  baseOf,
  clockMs,
  durationSent,
  instantAt,
  momentSent,
  startOf,
} from './activity.js';
import type { UnifiedFields } from './fields.js';
import { clearedSent, entry, invalid, type Part, type View } from './record.js';

const callCleared: UnifiedFields = { ...activityCleared, duration: 'durationSeconds', outcome: 'outcome' };

export const callUnified: UnifiedFields = { ...activityUnified, ...callCleared, due_date: 'at', due_time: 'at' };

export function callOf(activity: VendorActivity, view: View): Call {
  const duration = clockMs(activity.duration);
  return {
    ...baseOf(activity, view),
    at: instantAt(startOf(activity)),
    ...entry('durationSeconds', duration === undefined ? undefined : duration / 1000),
    ...entry('outcome', activity.outcome?.toString()),
  };
}

const lengthSent = (seconds: number | undefined): Part =>
  seconds === undefined ? { ok: true, value: {} } : durationSent('durationSeconds', seconds * 1000);

function outcomeSent(outcome: string | undefined, { definitions }: View): Part {
  if (outcome === undefined) return { ok: true, value: {} };
  const options = definitions.find(({ key }) => key === 'outcome')?.options ?? [];
  if (options.some(({ key }) => key === outcome)) return { ok: true, value: { outcome: Number(outcome) } };
  return invalid('outcome', 'This CRM account has no such outcome of a call. Give the key of one it lists.');
}

/** The body of a create or an update of a call. */
export function callSent(changes: CallUpdate, view: View, { clear }: Edit<Call>): Outcome<JsonObject> {
  return activitySent(clearedSent(callCleared, clear), changes, [
    changes.at === undefined ? { ok: true, value: {} } : momentSent(Date.parse(changes.at)),
    lengthSent(changes.durationSeconds),
    outcomeSent(changes.outcome, view),
  ]);
}

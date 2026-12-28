// How a task maps to and from a Pipedrive activity of any type but call and meeting. Written from:
// https://developers.pipedrive.com/docs/api/v2/openapi.yaml (GET, POST, PATCH /activities: due_date, due_time, done,
// marked_as_done_time, priority: "Mappable to a specific string using activityFields API"; GET /activityFields)
// Seen in an account on 2026-12-28: the options of `priority` are High, Medium and Low, and null takes it off.
import { type Due, type JsonObject, LocalDate, type Task, type TaskUpdate } from '@gimble/server';
import type { Outcome } from '@gimble/server/connector';
import type { VendorActivity } from '../vendor/activity.js';
import { activityCleared, activitySent, activityUnified, baseOf, type Edit } from './activity.js';
import { instantAt, momentOf, momentSent } from './activity.js';
import type { UnifiedFields } from './fields.js';
import { clearedSent, entry, invalid, type Part, type View } from './record.js';
import { v2Instant } from './time.js';

/** The task fields a clear empties, by field code. */
const taskCleared: UnifiedFields = { ...activityCleared, priority: 'priority' };

export const taskUnified: UnifiedFields = {
  ...activityUnified,
  ...taskCleared,
  due_date: 'due',
  due_time: 'due',
  done: 'done',
  marked_as_done_time: 'completedAt',
};

/** A due date with no time is a date; with a time it is a moment in UTC. */
function dueOf(activity: VendorActivity): Due | undefined {
  const date = LocalDate.safeParse(activity.due_date?.slice(0, 10)).data;
  if (date === undefined) return undefined;
  const moment = momentOf(activity.due_date, activity.due_time);
  return activity.due_time && moment !== undefined
    ? { kind: 'instant', at: instantAt(moment) }
    : { kind: 'date', date };
}

/** The label of the option for each priority. The ids of the options belong to the account. */
const labels = { high: 'High', normal: 'Medium', low: 'Low' } as const;

const optionsOf = ({ definitions }: View) => definitions.find(({ key }) => key === 'priority')?.options ?? [];

function priorityOf({ priority }: VendorActivity, view: View): Task['priority'] {
  const label = optionsOf(view).find(({ key }) => key === String(priority))?.label;
  return (['high', 'normal', 'low'] as const).find((each) => labels[each] === label);
}

function prioritySent(priority: Task['priority'], view: View): Part {
  if (priority === undefined) return { ok: true, value: {} };
  const option = optionsOf(view).find(({ label }) => label === labels[priority]);
  if (option === undefined) return invalid('priority', 'This account does not have this priority. Leave it out.');
  return { ok: true, value: { priority: Number(option.key) } };
}

export function taskOf(activity: VendorActivity, view: View): Task {
  const done = activity.done === true;
  return {
    ...baseOf(activity, view),
    ...entry('due', dueOf(activity)),
    done,
    ...entry('priority', priorityOf(activity, view)),
    ...entry('completedAt', done ? v2Instant(activity.marked_as_done_time) : undefined),
  };
}

function dueSent(due: Due | undefined): Part {
  if (due === undefined) return { ok: true, value: {} };
  if (due.kind === 'date') return { ok: true, value: { due_date: due.date, due_time: null } };
  return momentSent(Date.parse(due.at));
}

/** The body of a create or an update of a task. */
export function taskSent(changes: TaskUpdate, view: View, { clear }: Edit<Task>): Outcome<JsonObject> {
  return activitySent(clearedSent(taskCleared, clear), changes, [
    { ok: true, value: entry('done', changes.done) },
    dueSent(changes.due),
    prioritySent(changes.priority, view),
  ]);
}

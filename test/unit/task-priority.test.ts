import { type FieldDefinition } from '@gimble/server';
import { TenantSettings } from '@gimble/server/connector';
import { describe, expect, it } from 'vitest';
import { definitionOf } from '../../src/map/fields.js';
import { taskOf, taskSent, taskUnified } from '../../src/map/task.js';
import { VendorActivity } from '../../src/vendor/activity.js';

const field = (labels: readonly string[]): FieldDefinition =>
  definitionOf(
    'task',
    {
      field_name: 'Priority',
      field_code: 'priority',
      field_type: 'enum',
      options: labels.map((label, index) => ({ id: 29 + index, label })),
      is_custom_field: false,
    },
    taskUnified,
  );
const viewWith = (...labels: readonly string[]) => ({
  definitions: [field(labels)],
  settings: TenantSettings.parse({}),
});
const view = viewWith('High', 'Medium', 'Low');
const task = (priority: number | null) =>
  VendorActivity.parse({ id: 5, type: 'task', add_time: '2026-01-01T00:00:00Z', priority });

describe('the priority of a task', () => {
  it.each([
    ['high', 29],
    ['normal', 30],
    ['low', 31],
  ] as const)('reads and writes %s by the label of its option', (priority, id) => {
    expect(taskOf(task(id), view).priority).toBe(priority);
    expect(taskSent({ priority }, view, { clear: [] })).toEqual({ ok: true, value: { priority: id } });
  });

  it('reads none when the task has none, or an option with another label', () => {
    expect(taskOf(task(null), view)).not.toHaveProperty('priority');
    expect(taskOf(task(29), viewWith('Urgent'))).not.toHaveProperty('priority');
  });

  it('refuses a priority the account has no option for', () => {
    const got = taskSent({ priority: 'low' }, viewWith('High', 'Medium'), { clear: [] });
    expect(got).toMatchObject({ ok: false, error: { code: 'validation_failed', issues: [{ path: 'priority' }] } });
  });

  it('takes the priority off with null', () => {
    expect(taskSent({}, view, { clear: ['priority'] })).toEqual({ ok: true, value: { priority: null } });
  });
});

import { type FieldDefinition } from '@gimble/core';
import { TenantSettings } from '@gimble/core/connector';
import { describe, expect, it } from 'vitest';
import { callOf, callSent, callUnified } from '../../src/map/call.js';
import { definitionOf } from '../../src/map/fields.js';
import { VendorActivity } from '../../src/vendor/activity.js';

const field: FieldDefinition = definitionOf(
  'call',
  {
    field_name: 'Outcome',
    field_code: 'outcome',
    field_type: 'enum',
    options: [
      { id: 32, label: 'Connected' },
      { id: 34, label: 'No answer' },
    ],
    is_custom_field: false,
  },
  callUnified,
);
const view = { definitions: [field], settings: TenantSettings.parse({}) };
const call = (outcome?: number | null) =>
  VendorActivity.parse({ id: 5, type: 'call', add_time: '2026-01-01T00:00:00Z', outcome });

describe('the outcome of a call', () => {
  it('is the key of an option of its field', () => {
    expect(field).toMatchObject({
      unifiedField: 'outcome',
      options: [{ key: '32', label: 'Connected' }, { key: '34' }],
    });
    expect(callOf(call(34), view).outcome).toBe('34');
    expect(callSent({ outcome: '34' }, view, { clear: [] })).toEqual({ ok: true, value: { outcome: 34 } });
  });

  it('is left out when the call has none', () => {
    expect(callOf(call(null), view)).not.toHaveProperty('outcome');
    expect(callOf(call(), view)).not.toHaveProperty('outcome');
  });

  it.each(['99', 'Connected', ''])('is refused before a request when the account has no option %j', (outcome) => {
    const got = callSent({ outcome }, view, { clear: [] });
    expect(got).toMatchObject({ ok: false, error: { code: 'validation_failed', issues: [{ path: 'outcome' }] } });
  });

  it('is taken off with null', () => {
    expect(callSent({}, view, { clear: ['outcome'] })).toEqual({ ok: true, value: { outcome: null } });
  });
});

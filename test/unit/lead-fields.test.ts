import { CustomFieldWrite, FieldDefinition } from '@gimble/server';
import { TenantSettings } from '@gimble/server/connector';
import { describe, expect, it } from 'vitest';
import { leadCustomSent, leadOf } from '../../src/map/lead.js';

const [budget, tags, size] = ['b'.repeat(40), 'c'.repeat(40), 'd'.repeat(40)] as const;
const definition = (key: string, type: string, more: object = {}) =>
  FieldDefinition.parse({
    objectType: 'lead',
    key,
    label: key,
    type,
    custom: true,
    required: false,
    readOnly: false,
    ...more,
  });
const options = ['47', '48'].map((key) => ({ key, label: key, active: true }));
const definitions = [
  definition(budget, 'money'),
  definition(tags, 'multi_enum', { options }),
  definition(size, 'text'),
];
const viewWith = (settings: object) => ({ definitions, settings: TenantSettings.parse(settings) });
const view = viewWith({ defaultCurrency: 'USD' });

const read = (fields: object) =>
  leadOf({ id: 'adf21080-0e10-11eb-879b-05d71fb426ec', title: 'Lead', ...fields }, {}, view).customFields;
const sent = (customFields: object, given = view) => leadCustomSent(CustomFieldWrite.parse(customFields), given);

describe('the custom fields of a lead', () => {
  it('reads the choices of a multiple choice field, which come as one text', () => {
    expect(read({ [tags]: '47,48' })).toEqual({ [tags]: { type: 'multi_enum', value: ['47', '48'] } });
    expect(read({ [tags]: '47' })).toEqual({ [tags]: { type: 'multi_enum', value: ['47'] } });
    expect(read({ [tags]: '' })).toEqual({});
  });

  it('clears the amount and the currency of a money field together', () => {
    expect(sent({ [budget]: { type: 'clear' }, [size]: { type: 'clear' } })).toEqual({
      ok: true,
      value: { [budget]: null, [`${budget}_currency`]: null, [size]: null },
    });
  });

  it('sends the currency of the account with an amount that has none', () => {
    expect(sent({ [budget]: { type: 'money', value: { amount: '5' } } })).toEqual({
      ok: true,
      value: { [budget]: 5, [`${budget}_currency`]: 'USD' },
    });
  });

  it('asks for a currency when the account has none either', () => {
    expect(sent({ [budget]: { type: 'money', value: { amount: '5' } } }, viewWith({}))).toMatchObject({
      ok: false,
      error: { code: 'validation_failed', issues: [{ path: `customFields.${budget}` }] },
    });
  });
});

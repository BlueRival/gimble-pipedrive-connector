import { describe, expect, it } from 'vitest';
import { leads } from '../../src/lead.js';
import { callContext, fakeHttp } from './http.js';

const lead = (id: string, more: object = {}) => ({
  id,
  title: 'Big Order',
  organization_id: 512,
  origin: 'WebForms',
  add_time: '2026-01-02T03:04:05.000Z',
  ...more,
});
const page = (data: readonly object[]) => ({ success: true, data, additional_data: null });
const org = { id: 512, name: 'Example Co', website: 'https://example.com' };
const list = async (...bodies: readonly object[]) => {
  const { http, sent } = fakeHttp(bodies);
  return { got: await leads.list?.(callContext(http), {}), sent };
};

describe('leads: where they came from and what they became', () => {
  it('reads the source, and the website of the organization', async () => {
    const { got, sent } = await list(page([lead('a'), lead('b', { origin: '', organization_id: null })]), page([org]));
    const [linked, alone] = got?.ok ? got.value.items : [];
    expect(linked).toMatchObject({ source: 'WebForms', website: 'https://example.com' });
    expect(alone).not.toHaveProperty('source');
    expect(alone).not.toHaveProperty('website');
    expect(sent).toHaveLength(2);
  });

  it('reads when leads were converted from their deals, in one call', async () => {
    const converted = [lead('a', { deal_id: 7 }), lead('b', { deal_id: 8 })];
    const deals = page([{ id: 7, pipeline_id: 1, stage_id: 3, add_time: '2026-02-03T04:05:06Z' }]);
    const { got, sent } = await list(page(converted), page([org]), deals);
    expect(sent[2]).toMatchObject({ url: 'https://api.pipedrive.com/api/v2/deals', query: { ids: '7,8' } });
    const [first, gone] = got?.ok ? got.value.items : [];
    expect(first).toMatchObject({ converted: true, convertedDealId: '7', convertedAt: '2026-02-03T04:05:06Z' });
    expect(gone).toMatchObject({ converted: true, convertedDealId: '8' });
    expect(gone).not.toHaveProperty('convertedAt');
  });

  it('passes on a failed read of the deals', async () => {
    const { got } = await list(page([lead('a', { deal_id: 7 })]), page([org]), { data: 'x' });
    expect(got).toMatchObject({ ok: false, error: { code: 'response_invalid' } });
  });
});

import { describe, expect, it } from 'vitest';
import { Pipedrive } from '../../src/index.js';

describe('Pipedrive', () => {
  it('takes the request limits and the time limit of the options', () => {
    const limits = [{ kind: 'rate', scope: 'tenant', limit: 190, windowMs: 10_000 }] as const;
    expect(new Pipedrive({ clientId: 'client-1', clientSecret: 'secret-1', limits, timeoutMs: 5000 })).toMatchObject({
      limits,
      timeoutMs: 5000,
    });
  });

  it('has its own request limits and leaves the time limit to the core when the options name none', () => {
    const connector = new Pipedrive({ clientId: 'client-1', clientSecret: 'secret-1' });
    expect(connector.limits.length).toBeGreaterThan(0);
    expect(connector.timeoutMs).toBeUndefined();
  });

  it('uses the version the options name', () => {
    expect(new Pipedrive({ clientId: 'client-1', clientSecret: 'secret-1', defaultVersion: 'v2' }).defaultVersion).toBe(
      'v2',
    );
  });
});

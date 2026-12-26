// Runs the live suite once against a sandbox. The README names the environment variables it reads.
import { fileURLToPath } from 'node:url';
import { browserSignIn, runLive, webhookReceiver } from '@gimble/server/testkit';
import { expect, test } from 'vitest';
import { pipedrive } from '../../src/index.js';

const token = process.env['GIMBLE_PIPEDRIVE_TOKEN'] ?? '';
const clientId = process.env['GIMBLE_PIPEDRIVE_CLIENT_ID'] ?? '';
const clientSecret = process.env['GIMBLE_PIPEDRIVE_CLIENT_SECRET'] ?? '';
const app = clientId !== '' && clientSecret !== '';
const connectionFile = fileURLToPath(new URL('../../.env.connection', import.meta.url));
const seed = Number(process.env['GIMBLE_LIVE_SEED'] ?? String(Date.now() % 1_000_000));
const profile = process.env['GIMBLE_LIVE_PROFILE'] === 'hard' ? 'hard' : 'plain';
const fixtures =
  process.env['GIMBLE_LIVE_RECORD'] === '1' ? { fixtures: fileURLToPath(new URL('../fixtures', import.meta.url)) } : {};
const address = process.env['GIMBLE_LIVE_ADDRESS'] ?? '';

const needed =
  'Set GIMBLE_PIPEDRIVE_TOKEN to the personal API token of a user in a Pipedrive sandbox, ' +
  'or both GIMBLE_PIPEDRIVE_CLIENT_ID and GIMBLE_PIPEDRIVE_CLIENT_SECRET.';

/** Through the app when there is one: a person signs in once, and later runs use the kept connection. */
async function signIn() {
  if (!app) return { options: {}, inputs: { apiToken: token } };
  const browser = await browserSignIn({ port: 8765 });
  return { options: { clientId, clientSecret }, inputs: {}, signIn: browser, connectionFile };
}

test('the live suite passes against the sandbox', async () => {
  expect(app || token !== '', needed).toBe(true);
  const report = await runLive({
    connector: pipedrive,
    ...(await signIn()),
    seed,
    profile,
    ...fixtures,
    ...(address === '' ? {} : { receiver: await webhookReceiver({ address, port: 8766 }) }),
  });
  expect(report).toMatchObject({ ok: true, live: { passed: true, problems: [] } });
});

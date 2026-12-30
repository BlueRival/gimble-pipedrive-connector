const { createCore } = require('@gimble/core');
const { Pipedrive } = require('@gimble/pipedrive');

if (new Pipedrive({ clientId: 'client-1', clientSecret: 'secret-1' }).name !== 'pipedrive')
  throw new Error('The connector has no name.');
if (typeof createCore !== 'function') throw new Error('The core has no createCore function.');
console.log('Loaded with require.');

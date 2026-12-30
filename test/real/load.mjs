import { createCore } from '@gimble/core';
import { Pipedrive } from '@gimble/pipedrive';

if (new Pipedrive({ clientId: 'client-1', clientSecret: 'secret-1' }).name !== 'pipedrive')
  throw new Error('The connector has no name.');
if (typeof createCore !== 'function') throw new Error('The core has no createCore function.');
console.log('Loaded with import.');

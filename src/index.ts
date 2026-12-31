import { type ConnectorVersion, type CrmConnector, UsageError } from '@gimble/core/connector';
import { callFeatures, calls, meetingFeatures, meetings, taskFeatures, tasks } from './activity.js';
import { API_VERSION } from './api.js';
import { authFor } from './auth.js';
import { organizations, organizationFeatures } from './organization.js';
import { contactFeatures, contacts } from './contact.js';
import { dealFeatures, deals } from './deal.js';
import { fields } from './fields.js';
import { leadFeatures, leads } from './lead.js';
import { narrow } from './narrow.js';
import { noteFeatures, notes } from './note.js';
import { pipelineFeatures, pipelines } from './pipeline.js';
import { type PipedriveOptions, Options } from './options.js';
import { allowedHosts, displayName, limits } from './profile.js';
import { userFeatures, users } from './user.js';

export type { PipedriveOptions } from './options.js';

const version: ConnectorVersion = {
  features: {
    user: userFeatures,
    organization: organizationFeatures,
    contact: contactFeatures,
    deal: dealFeatures,
    lead: leadFeatures,
    pipeline: pipelineFeatures,
    task: taskFeatures,
    call: callFeatures,
    meeting: meetingFeatures,
    note: noteFeatures,
  },
  objects: {
    user: users,
    organization: organizations,
    contact: contacts,
    deal: deals,
    lead: leads,
    pipeline: pipelines,
    task: tasks,
    call: calls,
    meeting: meetings,
    note: notes,
  },
  fields,
  narrow,
};

function checked(given: PipedriveOptions): Options {
  const parsed = Options.safeParse(given);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map(({ path, message }) => `${path.join('.') || 'options'}: ${message}`);
  throw new UsageError(`The connector options are not valid. ${problems.join(' ')}`);
}

/** The Pipedrive connector, for `connectors` of `createCore`. Options that are wrong throw a `UsageError`. */
export class Pipedrive implements CrmConnector {
  readonly name = 'pipedrive';
  readonly displayName = displayName;
  readonly allowedHosts = allowedHosts;
  readonly versions = { [API_VERSION]: version };
  readonly defaultVersion: string;
  readonly auth: CrmConnector['auth'];
  readonly limits: CrmConnector['limits'];
  readonly timeoutMs: number | undefined;

  constructor(options: PipedriveOptions = {}) {
    const given = checked(options);
    this.auth = authFor(given);
    this.defaultVersion = given.defaultVersion ?? API_VERSION;
    this.limits = given.limits ?? limits;
    this.timeoutMs = given.timeoutMs;
  }
}

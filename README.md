# @gimble/pipedrive

<img src="https://bluerival.com/oss/gimble/_assets/_mascot/icon_center_300.png" alt="The gimble gibbon" width="180" align="right">

[![Release](https://github.com/BlueRival/gimble-pipedrive-connector/actions/workflows/release.yml/badge.svg)](https://github.com/BlueRival/gimble-pipedrive-connector/actions/workflows/release.yml)
[![codecov](https://codecov.io/gh/BlueRival/gimble-pipedrive-connector/branch/main/graph/badge.svg)](https://codecov.io/gh/BlueRival/gimble-pipedrive-connector)
[![Quality Gate Status](https://sonarqube.us/api/project_badges/measure?project=BlueRival_gimble-pipedrive-connector&metric=alert_status)](https://sonarqube.us/summary/new_code?id=BlueRival_gimble-pipedrive-connector)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/BlueRival/gimble-pipedrive-connector/badge)](https://scorecard.dev/viewer/?uri=github.com/BlueRival/gimble-pipedrive-connector)
[![Socket Badge](https://badge.socket.dev/npm/package/@gimble/pipedrive)](https://badge.socket.dev/npm/package/@gimble/pipedrive)

**The Pipedrive connector of [gimble](https://github.com/BlueRival/gimble), which puts one interface in front of many CRM systems.**

[Documentation](https://bluerival.com/oss/gimble/pipedrive) &middot; [Change log](https://github.com/BlueRival/gimble-pipedrive-connector/blob/main/CHANGELOG.md)

<br clear="right">

## Status

An early preview at version 0.0.x: the interface will change. It is tested against a Pipedrive test account.

## Setup

There are two ways to link Pipedrive accounts:

- A user's API token links one account. There is no app to make.
- An app with OAuth links your customers' accounts.

### 1. Install

```sh
npm install @gimble/server @gimble/pipedrive
```

### 2a. Copy an API token, for your own account

From Pipedrive: [How to find the API token](https://pipedrive.readme.io/docs/how-to-find-the-api-token).

1. Click your account name at the top right, then **Company settings**, **Personal preferences**, **API**.
2. Copy the token. A user has one token for each company. Making a new one ends the old one.

When there is no **API** tab, an admin has to
[turn it on](https://pipedrive.readme.io/docs/enabling-api-for-company-users) for the user.

### 2b. Register an app, for your customers' accounts

From Pipedrive: [Registering a private app](https://pipedrive.readme.io/docs/marketplace-registering-a-private-app).
You need a developer sandbox account, which is free.

1. In the sandbox, click your profile name at the top right and choose **Developer Hub**.
2. Click **Create an app**, then **Create private app**. The type cannot be changed later. A private app is installed through
   its link; a public one is listed on the Marketplace.
3. On **Basic info**, enter a name and your return address as the **Callback URL**. An app has one address. Click **Save**.
4. On **OAuth & access scopes**, select the scopes below, and copy the client id and the client secret.
5. Click **Change to live** when customers may install it.

### Scopes

The scopes are set in the Developer Hub, not by the connector. For everything the connector does, from
[Scopes and permissions](https://pipedrive.readme.io/docs/marketplace-scopes-and-permissions-explanations):

| Scope             | What needs it                   |
| ----------------- | ------------------------------- |
| `users:read`      | Users.                          |
| `contacts:full`   | Companies and contacts.         |
| `deals:full`      | Deals and pipelines, and notes. |
| `leads:full`      | Leads.                          |
| `activities:full` | Tasks, calls and meetings.      |
| `search:read`     | Search.                         |
| `webhooks:full`   | Receiving changes.              |

The `:read` scope in place of a `:full` one allows reading only.

### 3. Options

| Option           | Required    | What it is                                                                                      |
| ---------------- | ----------- | ----------------------------------------------------------------------------------------------- |
| `clientId`       | with an app | The client id of the app. Leave it out to link with an API token.                               |
| `clientSecret`   | with an app | The client secret of the app.                                                                   |
| `defaultVersion` | no          | The version of the vendor's API for new connections. There is one so far, which is the default. |
| `timeoutMs`      | no          | How long a request may take, in milliseconds. The default is 30,000.                            |

### 4. Link an account

The code of a link is the same for every CRM. The [functions of `@gimble/server`](https://github.com/BlueRival/gimble#functions)
say what `setup`, `connection` and `update` are. [`createApp`](https://github.com/BlueRival/gimble#createapp) does these
steps for you; its return address is `<publicUrl>/callback`.

With an app:

```js
import { connect, continueSetup, startSetup } from '@gimble/server';
import { pipedrive } from '@gimble/pipedrive';

const options = { clientId: '...', clientSecret: '...' };
const returnUrl = 'https://app.example.com/crm/callback';

const step = await startSetup({ connector: pipedrive, options, returnUrl });
// { ok: true, value: { kind: 'redirect', setup: '...', url: 'https://...' } }: send the browser to `url`

// At the return address, with the `setup` you kept and the query of the request:
const ready = await continueSetup({
  connector: pipedrive,
  options,
  setup,
  input: Object.fromEntries(url.searchParams),
});
// { ok: true, value: { kind: 'ready', connection: '...' } }: store `connection` as a secret

const opened = await connect({ connector: pipedrive, options, connection, update });
```

With an API token, setup shows a form with one field:

```js
import { connect, continueSetup, startSetup } from '@gimble/server';
import { pipedrive } from '@gimble/pipedrive';

const options = {};
const step = await startSetup({ connector: pipedrive, options, returnUrl: 'https://app.example.com/crm/callback' });
// { ok: true, value: { kind: 'form', setup: '...', fields: [...] } }: show the fields to the user

const ready = await continueSetup({ connector: pipedrive, options, setup, input: { apiToken: '...' } });
// { ok: true, value: { kind: 'ready', connection: '...' } }: store `connection` as a secret

const opened = await connect({ connector: pipedrive, options, connection, update });
```

### 5. What your customer does

With an app, they sign in to Pipedrive and approve the scopes. Each sign-in links one company, with the rights of the user
who signed in. Requests go to the company's own host, which Pipedrive names at sign-in.

To receive changes, see [Changes](#changes).

## Live test

`npm run test:live` runs the connector checks against a real Pipedrive account. It is never part of
`npm test` or CI. It reads these environment variables:

| Variable                         | What it holds                                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GIMBLE_PIPEDRIVE_TOKEN`         | The personal API token of a user in a Pipedrive sandbox. Needed when no app is given.                                                                                                                               |
| `GIMBLE_PIPEDRIVE_CLIENT_ID`     | The client id of your app. With it and the secret, the run signs in through the app.                                                                                                                                |
| `GIMBLE_PIPEDRIVE_CLIENT_SECRET` | The client secret of the same app.                                                                                                                                                                                  |
| `GIMBLE_LIVE_SEED`               | Optional: the number that picks the test data. Each run logs the seed it used, so a failing run can be repeated.                                                                                                    |
| `GIMBLE_LIVE_PROFILE`            | Optional: `hard` writes names with quotes and accents and empties every field that can be emptied.                                                                                                                  |
| `GIMBLE_LIVE_RECORD`             | Optional: `1` saves every call of the run under `test/fixtures/`, with the token and the account id replaced, for `npm test` to replay.                                                                             |
| `GIMBLE_LIVE_ADDRESS`            | Optional: a public https address that forwards to `http://localhost:8766` on your machine, such as that of a tunnel. With it, the run also checks that the CRM reports the records it creates, updates and deletes. |

With an app, register `http://localhost:8765/callback` as its return address. The first run logs an address to open in
your browser, where you sign in to the test account. The run keeps the connection in `.env.connection`, which git ignores,
and later runs use it without a sign-in. That file holds the credentials of the account. Delete it to sign in again.

The run creates records in the account and deletes them at the end.

## Request limits

The connector paces requests to the limits of Pipedrive's lowest plan for each sign-in: 80 per 2.5 seconds with OAuth,
18 per 2.5 seconds with an API token, and searches to 10 per 2.5 seconds with either. Higher plans allow more; pass your
plan's limits in `limitsOverride` to use them.

## Objects

- Users: list, get and search by exact email address (active users only), read only. A list holds every user in one page. A user who is not active is an archived user,
  and is listed only when `includeArchived` is set. Pipedrive keeps a user's full name only, so `firstName` and
  `lastName` are not read.
- Companies (Pipedrive organizations): list, get, create, update, delete, and search by exact name. Name, website,
  industry, employee count, owner and address can be read and written; a company has at most one address. Domain,
  description, parent company, emails, phones and annual revenue are not read. Lists of changes take whole seconds,
  oldest first. Search is not case sensitive in Pipedrive; the connector keeps only names that match exactly.
- Contacts (Pipedrive persons): list, get, create, update, delete, and search by exact email, phone or name. First and
  last name, owner, company, emails and phones can be read and written. Title, birthday and postal address are read
  only: Pipedrive takes them only from accounts with contact sync turned on. The full name is read only; a new contact
  needs a first or last name. The kinds of emails and phones are kept as
  Pipedrive labels: a personal email has the label `home`, and a label that is no kind reads as `other`. Only the
  first email and the first phone marked primary are read as primary.
- Leads: list, get, create, update, delete, convert, and search by exact name (the lead's title). A Pipedrive lead holds
  a title, an owner and links to one contact and one company, so a lead's names, emails, phones and title come from its
  contact and its company name from its company. First and last name, owner, company name, emails and phones can be
  written: a create makes the company (when a company name is given), the contact and the lead, in that order, and an
  update changes the linked contact and company, or makes and links them when the lead has none. If a step of a create
  fails, the error lists what was already made. Name, address, conversion state and the ids of the converted records are
  read only; website, source, lead status and conversion time are not read. Custom fields are the custom deal fields.
  With `includeArchived`, the archived leads follow the others in the same list. A list of changes may miss a lead that
  changes while the list is read; read the list again to catch it.
- Deals: list, get, create, update, delete, list deleted, and search by exact name. Name, amount, probability, expected close date,
  lost reason, company, owner, pipeline, stage and one contact can be read and written. Source, outcome, close time and
  archived status are read only. Each pipeline lists a won and a lost stage, `won:<pipeline id>` and
  `lost:<pipeline id>`: moving a deal to one of them closes it as won or lost and keeps its real stage, and moving it
  to a real stage opens it again. While a deal is open its close date is the expected one; once closed it is the day it closed. With
  `includeArchived`, the archived deals follow the others in the same list. Deleted deals are listed for 30 days after
  the delete, each with the time of the delete, and the list can start at a time.
- Pipelines: list and get, read only, with their stages in order, a stage's probability when the pipeline uses deal
  probability, and the won and lost stages described above. The default pipeline is the first one in Pipedrive's
  order. An account with more than 500 pipelines or more than 500 stages gets `unsupported`. Pipedrive
  leaves deleted pipelines and stages out of its lists.
- Tasks, calls and meetings (Pipedrive activities of type `call`, `meeting` and every other type, which reads as a
  task): list, get, create, update and delete. Subject, body (the note), owner, links, the task's due time and done
  state, the call's time and length, and the meeting's start, end, all-day flag, location and attendees can be read
  and written; a task's completion time is read only. An activity links at most one company, one deal and one lead,
  and any number of contacts. Times and lengths are whole minutes. An all-day meeting lasts one day. Lists hold only
  activities of their own kind, so a page may come back with fewer items than asked for.
- Notes: list, get, create, update and delete. The body, which Pipedrive keeps as HTML, is written as plain text and read
  as both. The author can be read and written. A note links at
  most one contact, one company, one deal and one lead, set when it is created. A list of changes may miss a note that
  changes while the list is read; read the list again to catch it.
- Custom fields: the version 2 field lists. Standard fields that back no unified field, such as LinkedIn, can be read
  as custom fields but not written. Address, time and range fields are not converted. An amount without a currency gets the currency of the signed-in
  user. Fields are read 500 at a time,
  so an object may have any number of them.
- Settings: the default currency and time zone are those of the user who signed in.

## Changes

`crm.changes.watch` makes webhooks in the customer's Pipedrive account, named `gimble`, and `crm.changes.stop` deletes
them. They report users, companies, contacts, deals, leads, pipelines, tasks, calls, meetings and notes that are
created, updated or deleted, and companies, contacts and deals that are merged.

- An app needs a scope that lets it manage webhooks.
- Pipedrive reports only the records that the signed-in user may see. Sign in as an admin to get them all.
- A user can have at most 40 webhooks. A watch on every object uses 9.
- Pipedrive waits 10 seconds for an answer. It deletes a webhook after 3 days without a successful one: start a new
  watch when changes stop arriving.

## Not yet checked against a Pipedrive account

These are taken from the documentation and wait for the live tests:

- Whether a person's title, birthday and postal address can be written on accounts with contact sync. An account
  without it refuses them.
- Which scope managing webhooks needs, and what Pipedrive sends when a record is restored or a lead is converted.

Home page: https://bluerival.com/oss/gimble/pipedrive

# Decisions about Pipedrive

What this connector does where Pipedrive leaves a choice, and what is not settled yet. "The contract", "the spec" and section
numbers without a file name mean the documents in https://github.com/BlueRival/gimble/tree/main/.agents.

- Notes: `vendors/pipedrive.md`.
- API: version 2 (`/api/v2/...`) for deals, persons, organizations, activities, pipelines, stages, the field
  endpoints, search and lead conversion. Version 1 (`/api/v1/...`) only where version 2 has no endpoint: leads, notes,
  users, activity types. The vendor ended support for the version 1 endpoints that version 2 replaces on 2026-08-01,
  so the connector never calls those.
- Sign-in: two methods. A connector with a client id and secret offers both, and without them only `key`.
  - `oauth`: Pipedrive sends `state` back to the return address, and `error=user_denied` when the person refuses (its
    OAuth page, read on 2026-12-30). Authorize at `oauth.pipedrive.com`, tokens at `oauth.pipedrive.com/oauth/token` with
    the client id and secret as HTTP basic auth and a form body. Access tokens last 60 minutes. The refresh token
    keeps its value and expires after 60 days without use, so a grant unused for 60
    days needs the install flow again (`auth_required`). `pkce: true`: the docs do not mention
    it, but a sign-in with a challenge was refused without its answer and taken with it (2026-12-26).
    `revoke` sends the refresh token to `oauth.pipedrive.com/oauth/revoke`, which also uninstalls the app there.
  - `key`: a user's personal API token in the `x-api-token` header. One per user; making a new one breaks the
    old. The sign-in calls the current-user endpoint.
- One company account per sign-in. `tenant.tenantId` is the numeric company id from the
  current-user endpoint. The token response's `api_domain` (the company's own host) is stored in
  `credentials.attributes.apiDomain` and is `apiBase`. For an API key `apiBase` is `https://api.pipedrive.com`.
  `TenantSettings` come from the current user (`default_currency`, `timezone_name`); company-level values are
  unsettled.
- allowedHosts: `oauth.pipedrive.com`, `api.pipedrive.com`, `*.pipedrive.com`.
- Objects:
  - user: `users` (v1), read only.
  - organization: `type` is always `company`, the one kind this connector gives. `organizations`. `domain` is read from `website` and written to it by core's `domainToWebsite`. No search by
    domain: the search looks at name, address, notes and custom fields only, and a filter on the website has to be saved
    in the account first (`POST /v1/filters`), which would leave filters there that nobody asked for. `parentOrganizationId`
    is not declared: `GET /v1/organizationRelationships` takes one `org_id`, so a page of 100 organizations would cost 100
    calls of 20 tokens each.
  - contact: `persons`; `organizationId` from `org_id` (one organization per person).
    `title`, `birthday` and `addresses` (`job_title`, `birthday`, `postal_address`) are read only: the vendor takes them
    only with contact sync. A create sends both name parts, `''` for the one not given; an update sends only the parts
    given. Email and phone labels: only `work` and `home` are documented, but any label is
    kept as sent (settled 2026-12-24), so each kind is written with its own label (`personal` as `home`), and a label
    that is no kind reads as `other`.
  - lead: `leads` (v1, UUID ids). A vendor lead holds a title and links to a person and an organization, not its own
    name and contact details. Read: `name` from the title; `emails`, `phones` and names from the linked person;
    `organizationName` from the linked organization (fetched in one batch per page with the `ids` filter); a title that is
    empty falls back to the person's name, then to the lead id. `title` from the person's `job_title`. `ownerId` from
    `owner_id`. `converted` and `convertedDealId` from the lead's `deal_id`, `convertedContactId` and
    `convertedOrganizationId` from its links once converted. `convertedAt` is the `add_time` of that deal, read in one batch
    per page: the deal is made when the lead is converted (settled 2026-12-28), and a deal that is gone gives none.
    `source` from `origin`, as for deals, and `website` from the organization; all three are read only. `leadStatus` is
    not read: a lead can have several labels, and Pipedrive has no other state for it. Lists are offset pages, as for notes, of at most 100, with `converted=true` so converted leads are listed too;
    `includeArchived` lists `leads/archived` after them through a cursor that starts with `archived:`, as for deals.
    An id that is not a UUID is `not_found` before any call. Create: the connector creates the organization when
    `organizationName` is set, then the person, then the lead, titled with the person's name; if a later call fails, the
    error carries `partial` with the ids already created, as for `convert`. Update: the organization step (rename the
    linked one, or make and link a new one), the person step (`PATCH` the linked person, or make and link a new one),
    then a `PATCH` of the lead's own fields; the title is not changed. A delete is `permanent`. Custom fields are the
    custom deal fields, as top-level keys of the lead (money as the key plus `<key>_currency`).
  - lead convert: declared, with `convertRequires: ['deal']`; the scope is `leads:full`. The vendor makes the deal
    from the lead as it stands, so the connector first sets the lead (one PATCH, only the keys that differ) to what
    the deal should have: `title` from `deal.name`, `person_id` and `organization_id` from `contact` and `organization`,
    `owner_id` from `ownerId`, `expected_close_date` from `deal.closeDate`. `create` takes the lead's own person or
    organization; a lead without one is `validation_failed`, because there is nothing to make one from. Organization
    `none` unlinks the organization. It then starts the job (`POST /api/v2/leads/{id}/convert/deal` with `stage_id`,
    or `pipeline_id` when no stage is given; a `won:` or `lost:` stage is `validation_failed`) and polls its status
    with core's `pollJob` until `completed`, `failed` or `rejected` (`timeout` after 2 minutes). `failed` and
    `rejected` are `rejected`, as is a lead that was converted already. If the conversion fails after the PATCH, the
    lead keeps the changes; no record was made.
  - deal: `deals`. `amount` from `value` and `currency`. `contactIds` is `[person_id]`; deal participants are not
    read in version 1. `outcome` from the deal `status` (`open`, `won`, `lost`). `closeDate` is
    `expected_close_date` while open and the local close date once closed; it is written to `expected_close_date`.
    `lostReason` exists only on a lost deal: the vendor refuses it on another one and drops it when the deal is
    reopened. A write of it with another stage, or on a create without a lost stage, is `validation_failed`; clearing it
    on a deal that is not lost changes nothing. `probability` can be written only when a pipeline has deal probability
    turned on (`narrow` reads the pipelines).
    Archived deals come from `deals/archived`; with `includeArchived` they follow the others through a cursor that
    starts with `archived:`.
  - pipeline: `pipelines` with their `stages`, `probability` from `deal_probability` when the pipeline has deal
    probability turned on. Won and lost are deal statuses, not stages, so each pipeline lists two more stages after
    its own, named `Won` and `Lost`: `won:<pipelineId>` and `lost:<pipelineId>`, outcomes `won` and `lost`. An update
    to one of them sets the deal status and keeps the deal's real stage; a read always reports the real stage, with
    `outcome` from the status. The default pipeline is the live one with the lowest `order_nr`, so every pipeline is
    read at once: one call for all pipelines and one for all stages, 500 each at most; an account with more is
    `unsupported`. A get reads the same two lists. A deleted pipeline is archived, and so are its stages.
  - task, call, meeting: `activities`, split by the activity type key: `call` is call, `meeting` is meeting, every
    other type (task, deadline, email, lunch, custom types) is task. The vendor has no filter by type, so each list
    reads every activity and keeps those of its own kind; a page may come back short. A get or write of an id of
    another kind, or of a deleted activity, is `not_found`, so an update or delete reads the activity first. A create
    sends the type key `task`, `call` or `meeting`. `note` is HTML (settled 2026-12-24), so it is `body` and `bodyHtml` as
    for notes; `participants` (else `person_id`), `org_id`,
    `deal_id` and `lead_id` are `links`, at most one organization, deal and lead. `due_date` and `due_time` are read as UTC
    and written in whole minutes: task, call and meeting declare `timePrecision: 'minute'`, so core refuses another
    moment; the connector refuses a `duration` that is not whole minutes or is
    longer than 9999:59, as `validation_failed`. Task: `due`
    is an instant with a time, a date without; `completedAt` from `marked_as_done_time`. `priority` is the
    id of an option of the field `priority`: the options labelled High, Medium and Low are `high`, `normal` and `low`,
    whatever their ids. An option with another label reads as none, and a write of a priority without its option is
    `validation_failed`; `null` takes it off (settled 2026-12-28). Call: `at` from the due date
    and time, `durationSeconds` from `duration`, `outcome` the id of an option of the field `outcome`, which belongs to the
    account; null takes it off (settled 2026-12-30). Meeting: `endAt` is the start plus `duration`; with no due time the
    meeting is all day and lasts one day, so a longer all-day meeting is `validation_failed`. A change to only one of
    `startAt`, `endAt` and `allDay` keeps the others from the current activity. `location` is the address `value`.
    Attendees are read with `include_fields=attendees`: `person_id` is a contact, `user_id` a user; `accepted`,
    `declined` and `tentative` are themselves, `noreply` and `needsAction` are `none`, and `none` is written as
    `noreply`. The vendor refuses an attendee without `email` and takes an empty one (seen on 2026-12-27), so an attendee
    without an address is sent with an empty one, which is read as none. Custom fields from `activityFields`.
  - note: `notes` (version 1 only), offset pages: the cursor is `next_start`, sorted by `id` (or by `update_time` with
    `updated_since` in whole seconds, so `modifiedSince` is `best_effort`: a note changed during the scan moves to the
    end and can push another past the offset). Inactive notes (`active_flag` false) are left out of lists and a get of
    one is `not_found`. `content` is HTML: `body` is sent and read as for HubSpot, and
    `bodyHtml` is read only. `user_id` is `ownerId`; there is no subject.
    `person_id`, `org_id`, `deal_id` and `lead_id` are `links`, at most one of each. An update that gives
    links sends all four, `null` for the kinds left out (`null` takes one off, seen on 2026-12-28). A note without any
    is refused by the vendor ("Note must be associated with at least one"), so `links` cannot be emptied. An update is a
    `PUT` of the given fields, without a read first. No custom
    fields; `fields.list` is empty. A delete is `permanent`.
  - email: not declared (the mailbox API is unsettled).
- Sync: version 2 lists take `updated_since`, sorted by update time ascending, cursor pages of up to 500
  (`modifiedSince: reliable`; the filter has whole seconds, so the cursor carries the last timestamp and id).
  Leads (v1) filter on their update time too (`updated_since`, sorted by `update_time`), but in offset pages, so
  `modifiedSince` is `best_effort` as for notes. Notes have no documented filter: `modifiedSince: none`.
- Deletes: deleted records are kept 30 days. Leads cannot be listed deleted; they learn of deletes from webhooks.
  `mergedInto` is not available from lists (webhooks carry it). Organizations, contacts, activities and notes come from
  `GET /v1/recents`, whose items carry `active_flag` false once deleted or merged away, which the documentation does not
  say (settled 2026-12-28). `update_time` is the time of the delete. The list is oldest first, leaves out the second of
  `since_timestamp` itself, and starts no earlier than one month back, so `deletedWindowDays` is 28. A changed record
  moves to the end, so the next page starts at the last second of the page before, and can repeat its records; an
  offset is used only while a page stays within one second. Deals use `status=deleted`. A delete sets `update_time`, for archived deals too (settled 2026-12-24), so the list takes
  `updated_since` and gives `update_time` as `deletedAt`, from `deals` and then `deals/archived`.
- Search: the vendor search endpoints with `exact_match`: persons by email, phone and name; organizations by name; leads
  and deals by title, the unified `name`; users by email with `GET /users/find` (version 1), active ones only. Name matches keep only exact ones, case included. Phone matches are then filtered by
  core's normalizer. A lead hit carries only the id and title, and leads have no list by ids, so each hit is read with
  its own call; a lead search page holds at most 20 hits, and a hit whose lead is gone is left out. Leads by email
  or phone: one person per page from `persons/search` with `limit=1`, then `leads` and `leads/archived` with that
  `person_id` (settled 2026-12-28; the search by title finds archived leads too). The cursor is the place among the
  leads, `|`, and the vendor cursor that finds the person. Organization domain
  search is not declared (the website field is not searchable). Search is index-served: `searchConsistency: eventual`.
- Concurrency: `optimisticConcurrency: false`.
- Clearing (seen on 2026-12-24): `null` empties custom fields, links, `probability`, `note`, `duration` and `location`.
  It is refused for `expected_close_date`, `lost_reason` and `website`, which `''` empties, for `industry`, which `0`
  empties (no option has the id 0), and for `address`, which `{}` empties. The owner, `value` and `employee_count`
  cannot be emptied, and an activity without a subject is named after its type, so these are not clearable.
- Hosts: an API token uses `https://api.pipedrive.com`, where version 1 is under `/v1`: leads are not found under
  `/api/v1` there. An OAuth grant uses the company's host, where both versions are under `/api`.
- Deleted records: a get of an organization, contact or deal still returns it for 30 days, with `is_deleted: true`; the
  connector answers `not_found`. A write to one is a `400` whose text says it is deleted, also `not_found`.
- Custom fields: the version 2 field endpoints, read in pages of 500 (`limit`, `cursor`). The key is the vendor's
  40-character field hash; leads use the deal fields. Values are in the record's `custom_fields` object. Type mapping:
  `varchar`, `varchar_auto` text; `text` textarea; `double` number; `monetary` money; `enum` enum and `set` multi_enum,
  with option ids as keys; `date` date; `phone` phone; `user` user; `org` reference to organization; `people` reference to
  contact; `time`, `timerange`, `daterange`, `address` unknown.
- Limits: the daily budget is counted in cost units per call, which the limiter does not count, so there is no
  `daily_quota` rule; the budget shows up as `quota_exhausted` errors. Burst rules per grant, the lowest plan's values
  by default (the option `limits` replaces them): 80 requests for OAuth, 20 for an API key, and always 10 for the
  `<object>.search` operations. The docs count them over 2 seconds; a sandbox refused 20 every 2 seconds and took 20
  every 2.5, so the rules use 2.5 seconds. The API key rule is 18, because a sign-in with the key makes requests that
  core does not count. A burst `429` has `retry-after: 2`. Quota readings from the rate limit headers.
- Errors: `{ success: false, error, error_info }`. `402` (account not paid) and `415` (feature not enabled) are
  `plan_restricted`. `410` is `not_found`. `429` is `rate_limited`, or `quota_exhausted` when the window header still
  shows requests left. A `403` with an HTML body after repeated `429`s is `rate_limited`. A `403` for an entity limit
  is `rejected`.
- Settled on 2026-12-24 against a sandbox: the current-user endpoint gives `company_id`, `default_currency` and
  `timezone_name` of the user. Two persons can have the same email address: nothing is refused as a duplicate. A write of
  `job_title` is a `403` ("Contact sync fields are not allowed") without contact sync. The lists of pipelines and stages
  leave deleted ones out. `status=deleted` is refused for persons, organizations and activities. An attendee's status
  can be `accepted`, `declined`, `tentative`, `noreply` or `needsAction`, in a write too. Version 1 and version 2 give the
  same `due_time`, so it is UTC. A page of notes or leads holds 500 at most; a larger `limit` gives 500. `null` takes a
  link off a note. A deleted note is still given by a get, with `active_flag` false, and a `PUT` of `active_flag` true
  brings it back; a deleted lead is gone. Notes have no custom fields. A conversion took one second, and the deal takes
  the lead's title, owner, person, organization, value and close date. A get of a lead right after its conversion is
  `not_found`.
- Custom field values, settled on 2026-12-24 with a field of each type: version 2 gives and takes them as documented, and
  gives an amount without a currency the currency of the user. A lead (version 1) has plain values at its top. The
  choices of a `set` field are one text, `47,48`, though a write takes a list. The amount and the currency of a money
  field are taken only together, also to empty them, so the connector sends the currency of the user when none is given.
  `annual_revenue` of an organization is a choice of ranges in US dollars, so it is a custom field and not
  `annualRevenue`. The person field lists name the codes `emails` and `phones`; without contact sync they have no
  `job_title`, `birthday` or `postal_address`.
- Unsettled: how a daily budget `429` differs from a burst `429`; the mailbox API for email; that the type keys
  `task`, `call` and `meeting` exist in every account; whether a lead's title should follow a name change.

- Webhooks are for version 2 of gimble (https://github.com/BlueRival/gimble/issues/80). The connector read them until
  0.0.21, whose `src/changes.ts` and `src/map/event.ts` hold the working code. How it worked: version 2 webhooks and basic auth, whose password is the secret of the watch. One webhook
  for each entity: tasks, calls and meetings share `activity`, and pipelines need `pipeline` and `stage`. A stage that
  changes is an update of its pipeline. An activity whose type becomes another kind is `deleted` as the old kind and
  `created` as the new one. A delete with `merged_to_id` is `merged`.
- The address of a webhook keeps its query, which holds the id of the watch (settled 2026-12-24).
- The scope `webhooks:full` is enough to list, make and delete webhooks (settled 2026-12-26). The API definition names
  `admin`, which the app did not have.
- What webhooks send, seen in an account on 2026-12-27 with contacts, organizations, deals and a lead:
  - `meta.timestamp` is RFC 3339 with milliseconds, such as `2026-12-27T18:53:34.361Z`.
  - A merge of two contacts, organizations or deals sends one delete, whose `merged_to_id` names the record that is left.
    Nothing is sent about the one that is left.
  - A restored deal sends a `create`, and a restored contact a `change`. So a restore is `created` or `updated`; nothing
    in the request tells it from another create or change.
  - A converted lead sends a `delete`, next to a `change` with the same time. The deal it became sends a `create`.
  - Requests arrive within about 2 seconds and not in the order of the changes: a `change` of the lead came after its
    `delete`. `at` tells the order.
  - A new organization sends a `create` and a `change` of its `update_time` only.

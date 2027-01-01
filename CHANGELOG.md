# Change log

## 0.1.1 - 2027-01-01

- SECURITY.md says that version 0 is strictly for non-production use, and that all our software is used at your own risk and has no warranty.
- SECURITY.md no longer promises a time for an answer or a fix for version 0.

## 0.1.0 - 2026-12-31

- `companies` are now `organizations`, and every name with company in it follows, such as `organizationId`.
- Every organization has the type `company`.
- Needs `@gimble/core` 0.1.

## 0.0.24 - 2026-12-30

- Changed: the license is now the Apache License 2.0, which includes a patent grant. It was MIT. Versions up to 0.0.23 keep the MIT license.

## 0.0.23 - 2026-12-30

- Calls: the outcome can be read, written and cleared.

## 0.0.22 - 2026-12-30

- Breaking: `Pipedrive` replaces the earlier exports, and needs `@gimble/core` 0.0.208 or later.
- Breaking: reports of changes are gone until version 2 of gimble.
- Added: the `limits` option.
- Fixed: the `timeoutMs` option.

## 0.0.21 - 2026-12-29

- README: the section "Status" is gone.

## 0.0.20 - 2026-12-29

- The package now needs `@gimble/core`, the new name of `@gimble/server`. Install `@gimble/core` and change your imports to it.

## 0.0.19 - 2026-12-28

- Companies have a domain, read from their website and written to it.

## 0.0.18 - 2026-12-28

- Leads give their source, the website of their company and when they were converted.

## 0.0.17 - 2026-12-28

- Leads can be found by the email address or phone number of their contact.

## 0.0.16 - 2026-12-28

- The priority of a task can be read and written.

## 0.0.15 - 2026-12-28

- Deleted companies, contacts, tasks, calls, meetings and notes can be listed for 28 days.

## 0.0.14 - 2026-12-28

- The links of a note can be changed after it is made.

## 0.0.13 - 2026-12-27

- Document how restored records and converted leads are reported, and that changes can arrive out of order.

## 0.0.12 - 2026-12-27

- Internal: the live test is removed. Every test runs against mocked answers.

## 0.0.11 - 2026-12-27

- Internal: coverage has a floor of 90 percent of each kind, and the number of tests is no longer recorded.

## 0.0.10 - 2026-12-27

- Fixed: an attendee without an email address is no longer refused.

## 0.0.9 - 2026-12-27

- Added: the sign-in uses PKCE.

## 0.0.8 - 2026-12-26

- Changed: the README names the scope that an app needs to receive changes.

## 0.0.7 - 2026-12-26

- Added: `revoke` ends a customer's connection in Pipedrive.

## 0.0.6 - 2026-12-26

- Fixed: the scopes a customer granted are kept one by one.

## 0.0.5 - 2026-12-26

- Internal: the live test signs in through an app, and keeps the connection for later runs.

## 0.0.4 - 2026-12-26

- Internal: the install test installs exactly what the lock file names.

## 0.0.3 - 2026-12-26

- Fixed: the README gives a command for the live tests that works. `npm run test:live` takes no package name anymore.

## 0.0.2 - 2026-12-25

- Internal: the check of the source maps checks this package.

## 0.0.1 - 2026-12-24

- Added: the Pipedrive connector of gimble. It is tested against a Pipedrive test account.

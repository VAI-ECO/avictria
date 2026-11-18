# Backend readiness — 18 November 2026

**The running application uses a local SQLite DEMO adapter. It is not connected to Supabase or to live identity, payment or review services.** `supabase/schema.sql` prepares a separate Postgres/Supabase foundation. It has not been applied to a configured Supabase project. No VAIRIFY/ChainPass repository, hosted database, provider account or public deployment was changed.

## Prepared and checked

The schema separates a private `avictria_private` business-data schema from four public read-only directory projections. Every private table has RLS enabled and forced, and both browser roles have schema/table access revoked. Public tables grant only SELECT, with RLS excluding disabled locations/categories, pending copy, and unapproved or expired listings. The service role stays server-side. Explicit grants are required alongside policies; [Supabase documents these as separate access checks](https://supabase.com/docs/guides/database/postgres/row-level-security).

The prepared schema covers account links to Supabase Auth, site-scoped platform credentials, one-time challenge/receipt records, profiles and media moderation, cities/categories/CMS, pair Chat, blocks/unread positions/location previews, source-only TruRevu snapshots, configuration/audit, wallet ledger, city placements/metrics/reminders, reports and leads. Published profiles omit private rates and review history; the server applies owner visitor-visibility settings before returning those fields. The private schema must remain outside the exposed Data API schemas. [Supabase’s dedicated-schema guidance explains that boundary](https://supabase.com/docs/guides/api/securing-your-api#dedicated-api-schemas).

Database constraints and triggers also reject changed credential ownership, duplicate or reversed Chat pairs, nonparticipant Chat senders, messages after a block, incomplete location records, unauthorized approved-listing projections and closed reports without review evidence. Lapse/revocation disables published listings. Wallet evidence, configuration audit rows and source review snapshots are append-only. This does not replace the API’s authenticated-session checks, content moderation or authoritative external receipt validation.

The disposable PostgreSQL 17.10 fixture passes **37 contract checks: 14 positive/state checks and 23 expected refusals**. Its synthetic Supabase roles and minimal `auth.users` table test SQL syntax, grants, RLS and constraints; they do not reproduce Supabase Auth, PostgREST, Edge Functions, Storage or Realtime. The test creates a new temporary cluster, listens on its own Unix socket with TCP disabled, then stops and removes it. It never accepts an existing connection string. See `supabase/tests/last-run.json` for the tested hashes, timestamp and notices.

Run from the project root:

```sh
python3 supabase/tests/run_foundation.py
```

The sandbox blocks PostgreSQL shared memory, so this command required the reviewed escalation for its own disposable cluster. The initial restricted attempts created no existing-database effect. No automatic approval rejection remains outstanding.

## Current canon corrections

- `Shared-Reference/CHAINPASS-GUIDE.md:164`: the platform V.A.I. has **three letters and five digits**, stored as `ABC12345` and displayed as `ABC-12345`. SQL stores only that canonical eight-character platform value. Prior platform identifiers remain masked as the issuer-supplied `XXX-XX987`; no private root, legal identity, provider key or KYC record is accepted by this schema.
- `Shared-Reference/VAIRIFY-GUIDE.md:127–129`: current new TruRevu ratings use punctuality, attitude and communication, plus experience for a provider or financial compliance for a client. Overall is the average of **four** criteria; Hygiene is removed. Existing immutable historical reviews must not be rewritten or silently recalculated without the separate display/migration ruling.
- `Shared-Reference/VAIRIFY-GUIDE.md:180–186`: the comment limit is **400 Unicode codepoints**, including spaces/punctuation, rather than 400 words. The Postgres check uses `char_length`; the fixture accepts 400 emoji and rejects 401. The source consumer remains read-only; these constraints grant nobody review-write authority.

These later current-canon corrections resolve contradictions in the recovered Avictria brief. They do not activate live reviews or broaden cross-platform data permissions.

## Remaining production work

1. Establish the separate authorized Supabase target and current CLI configuration. The installed CLI failed even on `--version`/`migration new --help` because it tried to write sandbox-protected `~/.supabase/telemetry.json.tmp.*`. Therefore this is an explicitly named **schema draft**, not a fabricated timestamped migration. Repair the CLI environment, generate/review a migration using its current help, apply only to a fresh disposable local Supabase stack, and run native policy/advisor checks. The [November CLI v3 change](https://supabase.com/changelog/supabase-cli-v3) changes target defaults and hosted-change confirmation; commands must be rediscovered for the installed version.
2. Implement the live server/Edge adapter and Supabase Auth session binding, immutable ownership, privileged-role checks, strict request schemas, origin/CSRF/rate limits and idempotent transactions. Never trust user-editable metadata for administration. The SQLite DEMO text IDs and password hashes must not be copied into Supabase Auth as production credentials; canonical tables use UUIDs and `auth.users` links.
3. Bind and verify the real ChainPass controlled-origin box and assertion redemption against actual issuer/audience/nonce/session/expiry. Reject replay, mismatched subject/site and stale/revoked entitlement. Keep the root input entirely in ChainPass origin, and verify zero root hits in Avictria storage/logs with the real integration. No real root-bearing endpoint is invented here.
4. Resolve/configure Avictria advertising values and the approved payment processor. Implement authoritative verified provider receipts, integer credit accounting, concurrency-safe balance/spend/renewal transactions and actual reminder delivery. There are no prices seeded in the production schema. Local demo credits and an inbox reminder are not money or delivered email.
5. Obtain the permitted TruRevu source scope and credentials; verify qualifying encounter receipts, privacy and participant/capacity identity. Keep external review links separate. The live feed remains blocked; synthetic snapshots are clearly DEMO.
6. Configure private upload staging, MIME/size/content validation, moderation and access-controlled Storage delivery. No storage bucket/policy is deployed by this schema. Bind production photo approval to the uploaded immutable object/hash.
7. Complete native Supabase allow/deny tests, API/DB concurrency tests, source lifecycle/revocation tests, independent security review, backups/retention and production copy/domain configuration before any deployment. The raw SQL fixture is useful foundation evidence, not production acceptance.

The current brief’s configuration questions remain recorded in `AVICTRIA-STATE.md`. A demo default is not an owner policy decision. Real KYC, live Chat infrastructure, payment processing, cross-platform reviews and public release remain separate acceptance states.

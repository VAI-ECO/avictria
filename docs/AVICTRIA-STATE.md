# Avictria state — 18 November 2026

## Scope and architecture

Separate Avictria application implementing the current directory brief. Brand/design/copy use neutral placeholders. The supplied HTML archives are ChainPass pages, not Avictria designs. Private intake sources remain local and are excluded from GitHub.

- React 18 / Vite frontend.
- Node 26 local DEMO API with persisted SQLite, server-side cookie sessions and scrypt password hashes. Synthetic accounts use `.test` email addresses.
- Separate-origin identity DEMO box. Roots remain at that origin. Avictria redeems a one-time code server-side bound to its session and site.
- Neutral ChainPass package, optional VAIRIFY add-ons and shared site Chat/moderation code. Live adapters fail closed.
- Separate GO consumer with its own data and level gates, no Chat or TruRevu.
- Separately tested Supabase/Postgres RLS foundation. Production adapter and configured Supabase acceptance remain unfinished; SQLite results do not establish Supabase readiness.

No VAIRIFY or ChainPass repository was changed. No hosted database, provider, processor, live review, email or push service was connected. No public deployment or default-branch change occurred.

## Canon corrections

The brief's older TruRevu wording conflicts with current product canon. The implementation uses punctuality, attitude, communication and experience (provider) or financial compliance (client), average FOUR ratings, no hygiene criterion, and at most 400 Unicode codepoints. There is no local review-writing route.

Canonical platform number storage is three uppercase letters plus five digits (`ABC12345`), displayed `ABC-12345`. Masked prior values remain exactly as supplied. Root V.A.I.s are never Avictria fields or stored hashes.

## Implemented DEMO scope

Directory search and location/category routes; filters and pagination; profile detail/visibility; meta/canonical handling and local sitemap; CMS/blog/glossary/guides; responsive light/dark layouts; provider/client registration and identity attachment; active-level gates; provider draft/photo moderation; test-credit wallet; city sponsorship, early renewal preserving paid time, upcoming city changes, local reminders and daily metrics; persistent pair Chat; session-derived sender, participation checks, text/contact filtering, previewed and permitted one-time location snapshot, private block/report; priority trafficking queue and recorded admin review; newsletter/support/partnership leads; admin configuration/CMS/locations/categories.

Synthetic evidence is under `outputs/qa/` and `docs/qa/`. Final outcomes are recorded in [ACCEPTANCE.md](ACCEPTANCE.md). Intermediate failed-test captures are not acceptance proof.

## Outstanding live/product work

- Approved visual design, final assets/copy, actual social accounts and production legal pages.
- Configured Supabase stack, production API/edge/storage adapters, native auth/RLS acceptance and deployment configuration.
- Actual ChainPass platform registration/credentials and server-attested callbacks; real expiry/revocation propagation. Existing protected transport is retained as reference, not a connected endpoint.
- Live VAIRIFY TruRevu source and owner's cross-platform visibility decision; real VAI-CHECK/booking target resolution.
- Advertising prices, credit denomination/conversion, term/reminder policy, processor, client billing and remaining owner choices. Present values are labelled DEMO configuration, not approved prices.
- Live reminders/notifications, operational moderation, monitoring/backups and production legal approval.
- Shared-kit extraction to an independent repository remains an owner decision before the second site.

The demonstration is not production ready. Real identity checks, payments and live reviews remain **BLOCKED**.

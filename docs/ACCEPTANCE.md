# Avictria DEMO acceptance — 18 November 2026

**The functional local demonstration is implemented and tested. Production readiness remains incomplete.** The running application uses persisted SQLite, a separate simulated identity origin and synthetic accounts/credits/reviews. The Supabase schema is a separate foundation, not the running backend.

## Final results

| Check | Result | Evidence |
|---|---|---|
| Main React application and independent GO consumer build | PASS | `npm run build` |
| Backend, concurrency and shared-package tests | 19 / 19 PASS | `outputs/qa/final-tests.tap` |
| Public-page Chromium checks | 21 PASS | `outputs/qa/public/result.json` |
| Member browser journeys | 10 PASS | `docs/qa/member-ui/results.json`, `database-proof.json` |
| Identity boundary and GO consumer browser checks | 48 PASS | `outputs/qa/identity/result.json` |
| Postgres schema contract checks | 37 PASS | `supabase/tests/last-run.json` |
| Unexpected browser runtime errors | 0 | `outputs/qa/final-browser.log` |
| Synthetic roots in Avictria/GO requests, database rows/bytes/WAL and runtime log | 0 matches | identity result and member database proof |

The final combined browser pass ran against the **built** applications served by `npm start`, not only the Vite development server. The expected HTTP 422 in the member results demonstrates rejection of an off-site email address; it is not an unexpected failure. Intermediate `failure-*` images and the initial failed-run JSON are retained as diagnostic history, not acceptance evidence.

## Observable scope

1. Visitors browse cities, country/category/location routes, search/filter/paginate, open profiles, view privacy-controlled rates/history, expand FAQ and save newsletter/support/report leads. Local canonical/meta information, sitemap and noindex/robots handling are present. All imagery and people are synthetic placeholders.
2. Provider and client signup uses accepted DEMO terms/privacy controls, then a real cross-origin iframe interaction with the simulated issuer. The parent origin cannot read that input. Only an opaque one-time code crosses the boundary. Canonical eight-character platform credentials, origination and masked prior values persist. Replay, wrong origin, malformed/expired claims and concurrent identity rebinding are rejected.
3. No active PRO credential means no badge, Chat initiation, listing publication or advertising. Lapse hides public listings and private review history and refuses protected writes. The reusable badge observes its expiry; actual live ChainPass revocation propagation remains unconnected.
4. Test credits, conversion quotes, multi-city sponsorship, placement metrics and renewal persist. Early renewal appends a complete term after the existing paid-through time, retaining current city coverage and scheduling the new city set. A disposable-clock test proves local reminder creation; a running timer maintains the local inbox. No reminder email/push or money is sent.
5. Chat persists one pair thread across refresh. Server sessions determine the sender. Outsiders, forged sender fields, wrong threads, phone/email/handle content and writes after block/lapse are refused. A location needs a preview token bound to its sender/thread/coordinates plus explicit permission. Unread clearing sends no read receipt. Provider screens include the client’s permitted history summary. Blocking is private.
6. TruRevu consumes labelled synthetic source records. Four current-canon ratings and the 400-codepoint limit are enforced in the prepared source/schema. No review-writing form or local review-creation route exists. External links do not affect its score. The optional VAIRIFY package is distinct from neutral ChainPass identity code.
7. Provider drafts and images enter the moderation queue. Flagged contact content cannot be approved. Admin actions, CMS/config/location/category changes, leads and report review have database-effect tests. Trafficking reports create priority items, expose the supplied hotline and record review actions; local submission contacts no outside organization.
8. Desktop/mobile and light/dark screenshots are saved. The independent GO consumer uses the same neutral kit with a different site identifier and persisted GO badge, without Chat, TruRevu or booking modules.

## Visual evidence

- [Desktop home](../outputs/qa/public/home-desktop-light.png), [dark home](../outputs/qa/public/home-desktop-dark.png), [phone home](../outputs/qa/public/home-mobile-light.png)
- [Search](../outputs/qa/public/search-desktop-filtered.png), [profile](../outputs/qa/public/profile-desktop.png), [priority report](../outputs/qa/public/priority-report-persisted.png)
- [Provider account](qa/member-ui/provider-account.png), [preserved renewal](qa/member-ui/provider-renewal-preserved.png), [Chat/location](qa/member-ui/chat-location.png), [admin review](qa/member-ui/admin-report-review.png)
- [Identity attachment](../outputs/qa/identity/provider-pro-credential-persisted.png), [GO phone view](../outputs/qa/identity/go-consumer-active-mobile.png)

`outputs/qa/final-source-hashes.json` identifies the executable source inspected for this pass. Database snapshots and broker secrets are intentionally excluded from Git.

## Remaining blockers

Real ChainPass, KYC, actual payment processing, live TruRevu, native Supabase integration/acceptance, outbound notifications and public release remain **BLOCKED**. Final branding, production copy/legal documents, rates and processor, permitted cross-platform review scope and the other owner choices remain open. [State](AVICTRIA-STATE.md) and [backend readiness](BACKEND-READINESS.md) detail the boundaries. No production capability is claimed from a DEMO result, and no VAIRIFY or ChainPass source was modified.

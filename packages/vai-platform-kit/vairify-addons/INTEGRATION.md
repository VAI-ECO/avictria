# Optional VAIRIFY add-ons

These add-ons are independent of the neutral ChainPass package. A platform opts in separately; the GO example does not import them. No production VAIRIFY feed or booking operation is configured.

## Read-only TruRevu

Implement the `TruRevuSource` shape: `getHistory(subjectId)` resolves `{mode, reviews, summary}`. The bundled `DemoTruRevuSource` consumes supplied, explicitly synthetic fixtures. There is no review-writing operation. `LiveTruRevuSource.getHistory` refuses with BLOCKED until cross-platform history scope, permission and the real service integration are confirmed.

A new synthetic review is `{mode:'DEMO',id,reviewerVai,subjectType:'provider'|'client',qualifyingEncounter:true,criteria,comment,publishedAt}`. The three shared criteria are `punctuality`, `attitude`, `communication`. The fourth is `experience` when rating a provider or `financialCompliance` when rating a client. Each is an integer from 1 to 5; the average of **four** is calculated for these fixtures. Comments are limited to **400 Unicode codepoints** including spaces/punctuation. `parseDemoReview` refuses nonqualifying/malformed fixtures. This validates fixture shape; it does not establish an actual qualifying encounter.

Current owner canon removes Hygiene from new reviews and sets 400 characters. That supersedes the recovered brief's conflicting five-criterion/Hygiene/400-word text. No historical real review is migrated, hidden, recalculated or edited by this package.

Render `<TruRevuSummary summary={summary}/>` and `<TruRevuHistory reviews={reviews} summary={summary}/>` from `components.jsx`. Reviewer identity is V.A.I. only; never add names/handles/avatars. Server consumers must enforce owner visibility for anonymous visitors and access for verified members before returning history. Client-side hiding alone is insufficient. External review links remain separate and never contribute to these summaries.

## Booking and VAI-CHECK

`<BookOnVairify url={providerLinkedUrl}/>` renders only a valid HTTPS URL on `vairify.io`, `www.vairify.io` or `app.vairify.io`. Supply it only if the provider has linked an account; do not invent a link. It opens the external platform and does not create a booking locally.

`requestLiveVaiCheck()` always refuses with BLOCKED. DEMO TruRevu records do not prove face scans, identity verification, agreement or a real meeting.

Chat, contact filtering and trafficking reports belong to the sites' shared application code, not either integration package. Actual moderation/visibility/permission checks remain server responsibilities.

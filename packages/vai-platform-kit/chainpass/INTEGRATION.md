# ChainPass platform package

This neutral package has no VAIRIFY dependency. It supplies platform-number parsing/formatting, GO/ACCESS/PRO gates, a DEMO badge and a separate-origin DEMO sign-in box. It never performs KYC and cannot produce a live verified badge.

## Configure your platform

Create independent site settings, for example `{siteId:'example-directory', requiredLevel:'PRO', modules:{}}`. A GO-only consumer uses its own site ID and `requiredLevel:'GO'`. Platform numbers are scoped to the site; do not merge numbers across sites. The actual parser and formatter are copied unchanged from the existing consumer's `platformVai.ts`; see `../UPSTREAM-PROVENANCE.json`.

## DEMO flow

1. Start `createDemoBroker({secret,port:4174})` from `demo-broker.mjs` on **loopback only**. Generate a strong local DEMO secret in the launcher; pass it only to server processes through `DEMO_BROKER_SECRET`. The Avictria launcher preserves this secret in an ignored, permission-restricted local file to keep synthetic platform numbers stable across restarts. No key belongs in frontend environment variables. Default allowed parent origins are local ports 5173, 4173 and 4175.
2. The site backend creates a random 64-hex challenge, binds it to its current authenticated user/session and short expiry, and exposes `{challenge, brokerOrigin, siteId, requiredLevel, parentOrigin}` to the browser. `parentOrigin` must be an allowed exact origin.
3. Render `<ChainPassBox configuration={configuration} onCode={redeemOnYourServer}/>` from `components.jsx`. `onAssertion` is an alias for `onCode`. The callback receives a random **opaque code only**, never an identity object or root. The wrapper accepts messages only from the exact broker origin and iframe window.
4. Inside the separate-origin iframe, enter a **made-up** seven-character root. The iframe sends it only to its own DEMO issuer. The issuer derives a site-scoped synthetic platform number, never stores the root or a root hash, and keeps a one-time short-lived code in memory. "Get my V.A.I. — DEMO" sets the originating-platform flag. The ordinary button preserves a synthetic masked prior number. No identity check occurs.
5. The site backend calls `redeemDemoCode(code,{brokerOrigin,secret})` from `demo-client.mjs`. The broker consumes the code once. Check `siteId`, exact user/session challenge, challenge expiry, credential expiry and required level before storing the closed assertion. Invalidate the challenge atomically with attachment. Refuse any caller-supplied root, raw assertion or extra identity keys.

The closed server result is `{mode:'DEMO',siteId,challenge,platformVai,level,activeUntil,originatingPlatform,maskedPriorVais}`. `activeUntil` is ISO 8601. `platformVai` uses the unchanged parser's canonical eight-character `ABC12345`, formatted for display as `ABC-12345`. Prior numbers are only `XXX-XX987` masks. Never persist a root, an unmasked prior number or any broker request body. All demo accounts must be labelled synthetic.

Render `<VaiBadge identity={{mode:'DEMO',platformVai,level,activeUntil}} requiredLevel="PRO"/>` and gate actions with server-side `hasActiveVai`. The React component removes its active badge on expiry. It does not authorize actions; check the fresh database/session credential on every mutation. An explicit `status:'lapsed'`/`'inactive'` or `active:false` refuses the gate even before expiry.

## Live integration: BLOCKED

`liveChainPassClient()` always throws. The existing protected ChainPass transport is preserved unchanged as a **reference** in `../reference-consumer-client/proxyClient.ts`; it needs its established host session/CSRF/URL dependencies and an approved platform-sign-in endpoint. It is not imported into this DEMO application and is not a second live client. The shared parser is actively reused. The live host adaptation, signed source verification, registration and credentials require the existing ChainPass owner integration. Do not point the DEMO issuer at a real provider or reinterpret a DEMO assertion as genuine. No ChainPass repository changes were made.

The two consumer examples are Avictria (PRO) and `examples/go-consumer` (GO). Tests prove one-time redemption, expiry, platform separation and level separation; the GO app has no Chat or TruRevu import.

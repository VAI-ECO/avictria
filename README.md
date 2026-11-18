# Avictria

A separate React/Vite application with a persisted, loopback-only DEMO backend. All profiles, credentials, review histories, messages and credits are synthetic. No real verification, payment, booking, email or push service is connected.

## Run locally

Requires Node 26 and npm.

```sh
npm ci
npm run build
npm run dev
```

- Avictria: http://127.0.0.1:5173
- Separate ChainPass DEMO box: http://127.0.0.1:4174
- Blank GO-level consumer: http://127.0.0.1:4175

`npm start` serves the built applications on the same local ports. Data persists in the ignored `data/` directory. The launcher creates a private DEMO broker secret automatically. This demonstration is for local use only.

Use `provider@demo.test`, `client@demo.test`, `admin@demo.test`, `outsider@demo.test` or `lapsed@demo.test`, all with password `DemoPass123!`. New accounts use synthetic `.test` addresses. The separate DEMO box accepts a made-up seven-character root; Avictria receives only an opaque code and its own platform assertion. A simulated badge is not proof of real identity, age, screening or a signature.

## Included

Search, all brief filters/pagination, location/category/CMS pages, profile visibility, account and PRO gates, pair Chat, contact filtering, permission-bound location sharing, private block/report controls, profile/photo moderation, test wallet, multi-city sponsorship/renewal, local reminders, metrics, reports/leads and administrative configuration. Light/dark and responsive layouts use neutral placeholder copy and imagery.

The neutral ChainPass kit is separate from optional VAIRIFY add-ons. The GO consumer demonstrates reuse without Chat or TruRevu. See [integration notes](docs/INTEGRATION-NOTES.md), [state](docs/AVICTRIA-STATE.md) and [acceptance evidence](docs/ACCEPTANCE.md).

## Verify

```sh
npm test
npm run build
node tests/browser-public.mjs
python3 supabase/tests/run_foundation.py
```

Browser scripts require the local services and a Playwright Chromium installation (`npx playwright install chromium` if absent). They create synthetic local data. PostgreSQL schema checks create and clean up a disposable cluster; see [backend readiness](docs/BACKEND-READINESS.md).

The running DEMO uses SQLite through a Node adapter. `supabase/schema.sql` is a separately tested Postgres/RLS foundation, not a configured Supabase application. A production Supabase adapter and native acceptance remain unfinished.

The old splash page is preserved under `legacy/coming-soon/`. The inherited Azure workflow targets main/PRs. This development branch has not been merged, publicly deployed or used to change the public site.

# GO test consumer

This is a separate, blank GO-level consumer of **only** the neutral ChainPass package. It has no Chat, TruRevu or booking imports. It is an acceptance fixture, not the VAI Vault product or a second launched site.

From the Avictria root run `npm run build`, then start the normal root launcher (`npm run dev` or `npm start`). The launcher starts this server at `http://127.0.0.1:4175/` alongside the separate-origin DEMO broker. To run it independently after building: `DEMO_BROKER_SECRET=<same server-only secret as broker> node examples/go-consumer/server.mjs`.

Sign in with a made-up seven-character root in the separate-origin iframe. The GO app receives only a one-time opaque code, redeems it server-side and persists its own synthetic platform credential in ignored `data/go-demo.sqlite`. Refresh retains that session. The site ID is `blank-go-consumer`, different from Avictria, so the same synthetic root receives a different platform number. The cookie is HttpOnly, SameSite Strict and limited to `/api/go`; the stored session ID is a hash of a random token, not of a root.

All badges remain labelled DEMO. No real identity/age verification, KYC, payment, review or booking occurs. The GO test cannot satisfy Avictria's PRO gate.

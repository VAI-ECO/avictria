import { createServer } from "node:http";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parseDemoAssertion, VAI_LEVELS } from "./identity.mjs";

const TOKEN = /^[a-f0-9]{64}$/;
const SITE = /^[a-z0-9-]{1,64}$/;
const localOrigins = [
  "http://127.0.0.1:5173",
  "http://127.0.0.1:4173",
  "http://127.0.0.1:4175",
  "http://localhost:5173",
  "http://localhost:4173",
  "http://localhost:4175",
];

/** Ephemeral issuer. No root, root hash, email, name or request body is persisted or logged. */
export function createDemoIssuer({
  secret,
  now = () => Date.now(),
  codeLifetimeMs = 120000,
} = {}) {
  if (typeof secret !== "string" || secret.length < 32)
    throw new Error("DEMO broker secret required");
  const codes = new Map();
  function cleanup() {
    for (const [code, record] of codes)
      if (record.expires <= now()) codes.delete(code);
  }
  return {
    issue(input) {
      cleanup();
      if (codes.size >= 10000) throw new Error("DEMO issuer busy");
      if (
        !input ||
        Object.keys(input).sort().join(",") !==
          "challenge,level,originating,root,siteId" ||
        typeof input.root !== "string" ||
        !/^[A-Z0-9]{7}$/.test(input.root) ||
        !SITE.test(input.siteId) ||
        !TOKEN.test(input.challenge) ||
        !VAI_LEVELS.includes(input.level) ||
        typeof input.originating !== "boolean"
      )
        throw new Error("Invalid DEMO entry");
      // Site scoping is deliberate: a second platform receives a different identifier.
      const bytes = createHmac("sha256", secret)
        .update(input.siteId + "\0" + input.root)
        .digest();
      const prefix = [...bytes.subarray(0, 3)]
        .map((b) => String.fromCharCode(65 + (b % 26)))
        .join("");
      const suffix = String(bytes.readUInt32BE(3) % 100000).padStart(5, "0");
      const assertion = parseDemoAssertion({
        mode: "DEMO",
        siteId: input.siteId,
        challenge: input.challenge,
        platformVai: prefix + "-" + suffix,
        level: input.level,
        activeUntil: new Date(now() + 86400000).toISOString(),
        originatingPlatform: input.originating,
        maskedPriorVais: input.originating ? [] : ["XXX-XX987"],
      });
      const code = randomBytes(32).toString("hex");
      codes.set(code, { assertion, expires: now() + codeLifetimeMs });
      return code;
    },
    redeem(code) {
      cleanup();
      if (!TOKEN.test(code)) throw new Error("DEMO code refused");
      const record = codes.get(code);
      if (!record) throw new Error("DEMO code refused");
      codes.delete(code);
      return record.assertion;
    },
    pendingCount() {
      cleanup();
      return codes.size;
    },
  };
}

function equalSecret(value, expected) {
  if (typeof value !== "string" || value.length !== expected.length)
    return false;
  return timingSafeEqual(Buffer.from(value), Buffer.from(expected));
}
async function readBody(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    throw new Error("Invalid content type");
  let body = "";
  for await (const part of req) {
    body += part;
    if (Buffer.byteLength(body) > 4096) throw new Error("Request too large");
  }
  return JSON.parse(body);
}
function boxHtml({ siteId, challenge, parentOrigin, level, nonce }) {
  const config = JSON.stringify({ siteId, challenge, parentOrigin, level });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ChainPass DEMO box</title><style nonce="${nonce}">
  *{box-sizing:border-box}body{margin:0;padding:22px;font:15px/1.5 system-ui,sans-serif;color:#172534;background:#f4f7f9}h1{font-size:21px;margin:0 0 4px}p{margin:8px 0 16px;color:#4b5c6b}label{display:block;font-weight:650;margin:10px 0 4px}input{padding:10px;border:1px solid #a9b8c6;border-radius:6px;width:100%;font:inherit}button{padding:10px 14px;border:0;border-radius:7px;background:#243e50;color:white;cursor:pointer;font:inherit;font-weight:650;margin-top:12px}button.secondary{color:#243e50;background:#dde7ec;margin-left:6px}.note{font-size:12px;color:#526575}#status{font-size:13px;margin-top:12px}input:focus-visible,button:focus-visible{outline:3px solid #8bb7d1;outline-offset:2px}
  </style></head><body><h1>ChainPass · DEMO</h1><p>Separate-origin sign-in simulation. No real identity verification.</p><form id="entry"><label for="root">Synthetic 7-character root</label><input id="root" maxlength="7" minlength="7" pattern="[A-Za-z0-9]{7}" autocomplete="off" spellcheck="false" placeholder="DEMO123" required><div class="note">Use a made-up value only. It stays inside this DEMO origin.</div><button type="submit">Use DEMO V.A.I.</button><button class="secondary" id="enrol" type="button">Get my V.A.I. — DEMO</button></form><div id="status" role="status"></div><script nonce="${nonce}">
  const config=${config};const root=document.getElementById('root');const status=document.getElementById('status');
  async function submit(originating){status.textContent='Creating a one-time DEMO code…';const value=root.value.trim().toUpperCase();if(!/^[A-Z0-9]{7}$/.test(value)){status.textContent='Enter a made-up 7-character root.';return;}try{const response=await fetch('/issue',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({root:value,siteId:config.siteId,challenge:config.challenge,level:config.level,originating})});root.value='';if(!response.ok)throw Error();const result=await response.json();parent.postMessage({type:'chainpass:demo-code',code:result.code},config.parentOrigin);status.textContent='DEMO code sent. No root was sent to the platform.';}catch{root.value='';status.textContent='The DEMO box is unavailable. Refresh to try again.';}}
  document.getElementById('entry').addEventListener('submit',e=>{e.preventDefault();submit(false);});document.getElementById('enrol').addEventListener('click',()=>{if(!root.value)root.value='DEMO123';submit(true);});
  </script></body></html>`;
}

export function createDemoBroker({
  secret = process.env.DEMO_BROKER_SECRET,
  port = 4174,
  allowedParentOrigins = localOrigins,
  now,
} = {}) {
  const issuer = createDemoIssuer({ secret, now });
  const server = createServer(async (req, res) => {
    const base = `http://127.0.0.1:${server.address()?.port ?? port}`;
    const url = new URL(req.url, base);
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    const json = (status, data) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    try {
      if (req.method === "GET" && url.pathname === "/health")
        return json(200, { mode: "DEMO", connectedToChainPass: false });
      if (req.method === "GET" && url.pathname === "/box") {
        const {
          siteId,
          challenge,
          parentOrigin,
          level = "PRO",
        } = Object.fromEntries(url.searchParams);
        if (
          !SITE.test(siteId ?? "") ||
          !TOKEN.test(challenge ?? "") ||
          !VAI_LEVELS.includes(level) ||
          !allowedParentOrigins.includes(parentOrigin)
        )
          return json(400, { error: "Invalid DEMO box configuration" });
        const nonce = randomBytes(18).toString("base64");
        res.setHeader(
          "content-security-policy",
          `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; frame-ancestors ${allowedParentOrigins.join(" ")}`,
        );
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(boxHtml({ siteId, challenge, parentOrigin, level, nonce }));
        return;
      }
      if (req.method === "POST" && url.pathname === "/issue") {
        const origin = req.headers.origin;
        // CLI tests may omit Origin; browsers may only submit from this broker's own origin.
        if (
          origin &&
          ![base, base.replace("127.0.0.1", "localhost")].includes(origin)
        )
          return json(403, { error: "Origin refused" });
        return json(200, { code: issuer.issue(await readBody(req)) });
      }
      if (req.method === "POST" && url.pathname === "/redeem") {
        if (!equalSecret(req.headers["x-demo-broker-key"], secret))
          return json(403, { error: "DEMO redemption refused" });
        const body = await readBody(req);
        if (!body || Object.keys(body).join(",") !== "code")
          return json(400, { error: "Invalid DEMO code" });
        return json(200, issuer.redeem(body.code));
      }
      return json(404, { error: "Not found" });
    } catch {
      return json(400, { error: "DEMO request refused" });
    }
  });
  return {
    server,
    issuer,
    listen() {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve(server.address()));
      });
    },
    close() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const broker = createDemoBroker({
    port: Number(process.env.DEMO_BROKER_PORT || 4174),
  });
  await broker.listen();
  console.log(
    "ChainPass DEMO broker listening on loopback; no live connection",
  );
}

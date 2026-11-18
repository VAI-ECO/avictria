import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { redeemDemoCode } from "../../packages/vai-platform-kit/chainpass/demo-client.mjs";
import {
  parseDemoAssertion,
  hasActiveVai,
} from "../../packages/vai-platform-kit/chainpass/identity.mjs";

const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
const token = () => randomBytes(32).toString("hex");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const jsonContent = { "content-type": "application/json; charset=utf-8" };

export function createGoConsumer({
  port = 4175,
  dbPath = resolve(projectRoot, "data/go-demo.sqlite"),
  brokerOrigin = "http://127.0.0.1:4174",
  secret = process.env.DEMO_BROKER_SECRET,
  verifyAssertion,
  now = () => Date.now(),
  staticRoot = resolve(projectRoot, "dist-go"),
} = {}) {
  if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(
    "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS go_sessions(id TEXT PRIMARY KEY, expires INTEGER NOT NULL, challenge TEXT, challenge_expires INTEGER, identity_json TEXT);",
  );
  const verify =
    verifyAssertion ??
    ((code) => redeemDemoCode(code, { brokerOrigin, secret }));
  const server = createServer(async (req, res) => {
    const serverOrigin = `http://127.0.0.1:${server.address()?.port ?? port}`;
    const url = new URL(req.url, serverOrigin);
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    const json = (status, value) => {
      res.writeHead(status, jsonContent);
      res.end(JSON.stringify(value));
    };
    try {
      if (url.pathname.startsWith("/api/go/")) {
        if (!["GET", "POST"].includes(req.method))
          return json(405, { error: "Method refused" });
        if (
          req.method === "POST" &&
          req.headers.origin &&
          req.headers.origin !== serverOrigin &&
          req.headers.origin !== serverOrigin.replace("127.0.0.1", "localhost")
        )
          return json(403, { error: "Origin refused" });
        const incoming = req.headers.cookie
          ?.split(";")
          .map((part) => part.trim())
          .find((part) => part.startsWith("go_demo_sid="))
          ?.slice("go_demo_sid=".length);
        let session = /^[a-f0-9]{64}$/.test(incoming ?? "")
          ? db
              .prepare("SELECT * FROM go_sessions WHERE id=? AND expires>?")
              .get(hash(incoming), now())
          : null;
        if (!session) {
          const sid = token();
          session = {
            id: hash(sid),
            expires: now() + 86400000,
            challenge: null,
            challenge_expires: null,
            identity_json: null,
          };
          db.prepare("INSERT INTO go_sessions(id,expires) VALUES(?,?)").run(
            session.id,
            session.expires,
          );
          res.setHeader(
            "set-cookie",
            `go_demo_sid=${sid}; HttpOnly; SameSite=Strict; Path=/api/go; Max-Age=86400`,
          );
        }
        if (req.method === "GET" && url.pathname === "/api/go/session") {
          const identity = session.identity_json
            ? JSON.parse(session.identity_json)
            : null;
          return json(200, {
            mode: "DEMO",
            siteId: "blank-go-consumer",
            requiredLevel: "GO",
            identity: hasActiveVai(identity, "GO", now()) ? identity : null,
            modules: { chat: false, trurevu: false, booking: false },
          });
        }
        if (req.method === "GET" && url.pathname === "/api/go/challenge") {
          const challenge = token();
          db.prepare(
            "UPDATE go_sessions SET challenge=?,challenge_expires=? WHERE id=?",
          ).run(challenge, now() + 120000, session.id);
          return json(200, {
            challenge,
            brokerOrigin,
            siteId: "blank-go-consumer",
            requiredLevel: "GO",
            parentOrigin: serverOrigin,
          });
        }
        if (req.method === "POST" && url.pathname === "/api/go/logout") {
          db.prepare("DELETE FROM go_sessions WHERE id=?").run(session.id);
          res.setHeader(
            "set-cookie",
            "go_demo_sid=; HttpOnly; SameSite=Strict; Path=/api/go; Max-Age=0",
          );
          return json(200, { mode: "DEMO", signedOut: true });
        }
        if (req.method === "POST" && url.pathname === "/api/go/attach") {
          if (req.headers["content-type"]?.split(";")[0] !== "application/json")
            return json(400, { error: "JSON required" });
          let body = "";
          for await (const part of req) {
            body += part;
            if (Buffer.byteLength(body) > 1024)
              return json(413, { error: "Request too large" });
          }
          const input = JSON.parse(body);
          if (
            !input ||
            Object.keys(input).join(",") !== "code" ||
            typeof input.code !== "string" ||
            !/^[a-f0-9]{64}$/.test(input.code)
          )
            return json(400, { error: "Opaque DEMO code required" });
          if (!session.challenge || session.challenge_expires <= now())
            return json(409, { error: "DEMO challenge expired" });
          const identity = parseDemoAssertion(await verify(input.code));
          if (
            identity.siteId !== "blank-go-consumer" ||
            identity.challenge !== session.challenge ||
            !hasActiveVai(identity, "GO", now())
          )
            return json(403, { error: "DEMO assertion binding refused" });
          const { challenge: discarded, ...stored } = identity;
          const result = db
            .prepare(
              "UPDATE go_sessions SET identity_json=?,challenge=NULL,challenge_expires=NULL WHERE id=? AND challenge=? AND challenge_expires>?",
            )
            .run(JSON.stringify(stored), session.id, session.challenge, now());
          if (result.changes !== 1)
            return json(409, { error: "DEMO challenge already consumed" });
          return json(200, { mode: "DEMO", identity: stored });
        }
        return json(404, { error: "Not found" });
      }
      if (req.method !== "GET") return json(405, { error: "Method refused" });
      const requested =
        url.pathname === "/"
          ? "index.html"
          : decodeURIComponent(url.pathname).replace(/^\/+/, "");
      const file = resolve(staticRoot, requested);
      if (
        !file.startsWith(resolve(staticRoot) + "/") ||
        !statSync(file).isFile()
      )
        return json(404, { error: "Not found" });
      const types = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".svg": "image/svg+xml",
      };
      res.writeHead(200, {
        "content-type": types[extname(file)] ?? "application/octet-stream",
        "content-security-policy": `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-src ${brokerOrigin}; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`,
      });
      res.end(readFileSync(file));
    } catch {
      return json(400, { error: "GO DEMO request refused" });
    }
  });
  return {
    server,
    db,
    listen() {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve(server.address()));
      });
    },
    close() {
      return new Promise((resolve) =>
        server.close(() => {
          db.close();
          resolve();
        }),
      );
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const app = createGoConsumer({
    port: Number(process.env.GO_DEMO_PORT || 4175),
  });
  await app.listen();
  console.log("GO test consumer listening on loopback; DEMO only");
}

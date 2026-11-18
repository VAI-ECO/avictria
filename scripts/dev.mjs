import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { createServer, preview } from "vite";
import { createApp } from "../server/app.mjs";
import { createDemoBroker } from "../packages/vai-platform-kit/chainpass/demo-broker.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
await mkdir(resolve(root, "data"), { recursive: true });
const secretFile = resolve(root, "data/demo-broker-secret");
let secret = process.env.DEMO_BROKER_SECRET;
if (!secret) {
  try {
    secret = (await readFile(secretFile, "utf8")).trim();
  } catch {
    secret = randomBytes(48).toString("hex");
    await writeFile(secretFile, secret, { mode: 0o600, flag: "wx" });
  }
}
process.env.DEMO_BROKER_SECRET = secret;
const children = [];
let broker,
  app,
  web,
  closing = false;
async function close(code = 0) {
  if (closing) return;
  closing = true;
  for (const child of children) child.kill("SIGTERM");
  await Promise.allSettled([
    web?.close
      ? web.close()
      : web?.httpServer
        ? new Promise((r) => web.httpServer.close(r))
        : null,
    app?.close(),
    broker?.close(),
  ]);
  process.exit(code);
}
process.on("SIGINT", () => close());
process.on("SIGTERM", () => close());
try {
  broker = createDemoBroker({ secret });
  await broker.listen();
  app = createApp({
    dbPath: process.env.DEMO_DB_PATH || "data/avictria-demo.sqlite",
    appOrigin: "http://127.0.0.1:5173",
    brokerSecret: secret,
  });
  await new Promise((ok, no) => {
    app.server.once("error", no);
    app.server.listen(4173, "127.0.0.1", ok);
  });
  web = process.argv.includes("--built")
    ? await preview({
        root,
        preview: {
          host: "127.0.0.1",
          port: 5173,
          strictPort: true,
          proxy: {
            "/api": "http://127.0.0.1:4173",
            "/sitemap.xml": "http://127.0.0.1:4173",
            "/robots.txt": "http://127.0.0.1:4173",
          },
        },
      })
    : await createServer({ root });
  if (!process.argv.includes("--built")) await web.listen();
  const go = spawn(process.execPath, ["examples/go-consumer/server.mjs"], {
    cwd: root,
    env: process.env,
    stdio: ["ignore", "inherit", "inherit"],
  });
  children.push(go);
  go.on("error", (e) => {
    console.error("GO consumer failed:", e.message);
    close(1);
  });
  go.on("exit", (code) => {
    if (!closing && code !== 0) {
      console.error("GO consumer stopped.");
      close(code || 1);
    }
  });
  console.log("Avictria private DEMO: http://127.0.0.1:5173");
  console.log("Blank GO consumer: http://127.0.0.1:4175");
  console.log(
    "All data persists locally. No live identity, payment, review, email or push connections.",
  );
} catch (e) {
  console.error("Local DEMO could not start:", e.message);
  await close(1);
}

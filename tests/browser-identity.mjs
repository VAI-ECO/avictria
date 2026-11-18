import { chromium } from "playwright";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile, readFile, stat, unlink } from "node:fs/promises";
import assert from "node:assert/strict";

// End-to-end acceptance against the running private application, not a mocked page.
// Root values are synthetic, generated only in memory, and are never written to evidence.
const base = process.env.AVICTRIA_BASE_URL ?? "http://127.0.0.1:5173";
const goBase = process.env.AVICTRIA_GO_URL ?? "http://127.0.0.1:4175";
const broker = "http://127.0.0.1:4174";
const out = "outputs/qa/identity";
await mkdir(out, { recursive: true });
const roots = [
  "Q" + randomBytes(3).toString("hex").toUpperCase(),
  "T" + randomBytes(3).toString("hex").toUpperCase(),
];
const runId = Date.now().toString(36) + randomBytes(2).toString("hex");
const checks = [],
  errors = [],
  requests = [],
  consoleMessages = [],
  screenshots = [];
const browser = await chromium.launch({ headless: true });
const contexts = [];
const check = (name, truth) => {
  assert.ok(truth, name);
  checks.push(name);
};
const containsRoot = (value) =>
  roots.some((root) => String(value ?? "").includes(root));
const call = (page, path, body) =>
  page.evaluate(
    async ({ path, body }) => {
      const response = await fetch(path, {
        method: body === undefined ? "GET" : "POST",
        credentials: "same-origin",
        headers:
          body === undefined ? {} : { "content-type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, body: await response.json() };
    },
    { path, body },
  );

function monitor(page) {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => consoleMessages.push(message.text()));
  page.on("request", (request) => {
    const url = new URL(request.url());
    requests.push({
      origin: url.origin,
      path: url.pathname,
      method: request.method(),
      body: request.postData() ?? "",
      url: request.url(),
    });
  });
}

async function screenshot(page, name) {
  // Never capture a screenshot containing an entered synthetic root.
  for (const frame of page.frames()) {
    if (frame.url().startsWith(broker)) {
      const input = frame.locator("#root");
      if (await input.count())
        check(
          "Root input is empty before screenshot " + name,
          (await input.inputValue()) === "",
        );
    }
  }
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  screenshots.push(name + ".png");
}

async function createAccount(role, root, originating) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  contexts.push(context);
  const page = await context.newPage();
  monitor(page);
  await page.goto(base + "/account");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.locator("form select").first().selectOption(role);
  await page
    .getByLabel("Email", { exact: true })
    .fill(`identity-${role}-${runId}@demo.test`);
  await page
    .getByLabel("Password", { exact: true })
    .fill("SyntheticDemoPass123!");
  await page.locator("form input[type=checkbox]").nth(0).check();
  await page.locator("form input[type=checkbox]").nth(1).check();
  await page
    .getByRole("button", { name: "Create DEMO account", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Account & V.A.I.", exact: true })
    .waitFor();
  const unlinked = (await call(page, "/api/session")).body.user;
  check(
    `${role}: signup persisted with no credential`,
    unlinked.role === role &&
      unlinked.activeVai === false &&
      unlinked.platformVai === null,
  );
  check(
    `${role}: no-V.A.I. Chat creation refused`,
    (await call(page, "/api/chat/threads", { targetUserId: "provider-1" }))
      .status === 403,
  );
  if (role === "provider") {
    for (const [path, payload] of [
      ["/api/profile", {}],
      ["/api/wallet/topup", { amount: 5 }],
      ["/api/placements", { cityIds: ["new-york"] }],
    ]) {
      check(
        "Provider without V.A.I. refused: " + path,
        (await call(page, path, payload)).status === 403,
      );
    }
  }
  await screenshot(page, `${role}-before-vai`);
  const challengeResponse = page.waitForResponse((response) =>
    response.url().endsWith("/api/vai/challenge"),
  );
  await page
    .getByRole("button", { name: "Get my V.A.I. · DEMO", exact: true })
    .click();
  const configuration = await (await challengeResponse).json();
  check(
    `${role}: challenge is 64 hex and session-bound endpoint`,
    /^[a-f0-9]{64}$/.test(configuration.challenge),
  );
  const iframe = page.locator(
    'iframe[title="Separate-origin ChainPass DEMO sign-in box"]',
  );
  await iframe.waitFor();
  const frame = page.frameLocator(
    'iframe[title="Separate-origin ChainPass DEMO sign-in box"]',
  );
  await frame
    .getByLabel("Synthetic 7-character root", { exact: true })
    .waitFor();
  check(
    `${role}: iframe is a separate origin`,
    new URL(await iframe.getAttribute("src")).origin === broker &&
      broker !== new URL(base).origin,
  );
  const boundary = await page.evaluate(() => {
    try {
      return document.querySelector("iframe").contentWindow.document
        ? "readable"
        : "empty";
    } catch (error) {
      return error.name;
    }
  });
  check(
    `${role}: browser same-origin policy protects root field`,
    boundary === "SecurityError",
  );
  const beforeForged = requests.filter(
    (request) => request.path === "/api/vai/attach",
  ).length;
  await page.evaluate(() =>
    window.postMessage(
      { type: "chainpass:demo-code", code: "0".repeat(64) },
      window.location.origin,
    ),
  );
  await page.waitForTimeout(100);
  check(
    `${role}: wrong-origin postMessage ignored`,
    requests.filter((request) => request.path === "/api/vai/attach").length ===
      beforeForged,
  );
  await screenshot(page, `${role}-separate-origin-box-empty`);
  await frame
    .getByLabel("Synthetic 7-character root", { exact: true })
    .fill(root);
  await frame
    .getByRole("button", {
      name: originating ? "Get my V.A.I. — DEMO" : "Use DEMO V.A.I.",
      exact: true,
    })
    .click();
  await page
    .getByText(
      "DEMO platform assertion attached. No real identity check occurred.",
      { exact: true },
    )
    .waitFor();
  const linked = (await call(page, "/api/session")).body.user;
  check(
    `${role}: PRO synthetic credential active`,
    linked.mode === "DEMO" &&
      linked.activeVai &&
      linked.level === "PRO" &&
      /^[A-Z]{3}-\d{5}$/.test(linked.platformVai),
  );
  check(
    `${role}: originating flag preserved`,
    linked.originating === originating,
  );
  check(
    `${role}: masked prior numbers only`,
    originating
      ? linked.maskedPrior.length === 0
      : linked.maskedPrior.length === 1 &&
          /^XXX-XX\d{3}$/.test(linked.maskedPrior[0]),
  );
  await page.reload();
  await page
    .getByRole("heading", { name: "Account & V.A.I.", exact: true })
    .waitFor();
  const refreshed = (await call(page, "/api/session")).body.user;
  check(
    `${role}: identity and attribution persist after refresh`,
    refreshed.id === linked.id &&
      refreshed.platformVai === linked.platformVai &&
      refreshed.originating === originating,
  );
  await screenshot(page, `${role}-pro-credential-persisted`);
  const attachRequest = requests
    .filter((request) => request.path === "/api/vai/attach")
    .at(-1);
  const code = JSON.parse(attachRequest.body).code;
  check(
    `${role}: platform receives only opaque code`,
    Object.keys(JSON.parse(attachRequest.body)).join(",") === "code" &&
      /^[a-f0-9]{64}$/.test(code),
  );
  check(
    `${role}: actual broker code replay refused`,
    (await call(page, "/api/vai/attach", { code })).status === 401,
  );
  return { context, page, user: linked };
}

function scanDatabase(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
      )
      .all()
      .map((row) => row.name);
    const dump = tables.map((name) => ({
      name,
      rows: db.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`).all(),
    }));
    return {
      tables: tables.length,
      sqlRootHits: roots.reduce(
        (sum, root) =>
          sum +
          dump.reduce(
            (n, table) =>
              n +
              table.rows.filter((row) => JSON.stringify(row).includes(root))
                .length,
            0,
          ),
        0,
      ),
    };
  } finally {
    db.close();
  }
}

let failure;
try {
  const health = await fetch(base + "/api/health").then((response) =>
    response.json(),
  );
  check(
    "Actual runtime reports live integrations blocked",
    health.live.chainpass === "BLOCKED" &&
      health.live.payments === "BLOCKED" &&
      health.live.trurevu === "BLOCKED",
  );
  const provider = await createAccount("provider", roots[0], true);
  const client = await createAccount("client", roots[1], false);
  check(
    "Provider and client have distinct synthetic platform numbers",
    provider.user.platformVai !== client.user.platformVai,
  );

  const goPage = await provider.context.newPage();
  monitor(goPage);
  await goPage.goto(goBase + "/");
  await goPage
    .getByRole("heading", { name: "A blank GO-level site.", exact: true })
    .waitFor();
  await goPage
    .getByRole("button", { name: "Sign in — DEMO", exact: true })
    .click();
  const goFrame = goPage.frameLocator(
    'iframe[title="Separate-origin ChainPass DEMO sign-in box"]',
  );
  await goFrame
    .getByLabel("Synthetic 7-character root", { exact: true })
    .fill(roots[0]);
  await goFrame
    .getByRole("button", { name: "Get my V.A.I. — DEMO", exact: true })
    .click();
  await goPage
    .getByText("GO site access is active for this synthetic session.", {
      exact: true,
    })
    .waitFor();
  const goState = (await call(goPage, "/api/go/session")).body;
  check(
    "GO consumer stores its own canonical 8-character identifier",
    goState.identity?.level === "GO" &&
      /^[A-Z]{3}\d{5}$/.test(goState.identity.platformVai),
  );
  check(
    "Same root is separated across Avictria and GO platforms",
    goState.identity.platformVai !== provider.user.platformVai.replace("-", ""),
  );
  check(
    "GO consumer has no Chat, TruRevu or booking modules",
    goState.modules.chat === false &&
      goState.modules.trurevu === false &&
      goState.modules.booking === false,
  );
  check(
    "GO consumer has no Chat or review forms",
    (await goPage
      .locator(
        'textarea, input[type=file], a[href*="chat"], form[action*="review"]',
      )
      .count()) === 0,
  );
  check(
    "GO badge expressly says DEMO",
    await goPage
      .locator(".vai-badge")
      .getByText(/DEMO V.A.I./)
      .isVisible(),
  );
  await goPage.reload();
  await goPage
    .getByText("GO site access is active for this synthetic session.", {
      exact: true,
    })
    .waitFor();
  const goRefreshed = (await call(goPage, "/api/go/session")).body;
  check(
    "GO identity persists after browser refresh",
    goRefreshed.identity.platformVai === goState.identity.platformVai,
  );
  await screenshot(goPage, "go-consumer-active-desktop");
  await goPage.setViewportSize({ width: 390, height: 844 });
  check(
    "GO mobile has no horizontal overflow",
    await goPage.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await screenshot(goPage, "go-consumer-active-mobile");

  const mainRequests = requests.filter((request) =>
    [
      new URL(base).origin,
      "http://127.0.0.1:4173",
      new URL(goBase).origin,
    ].includes(request.origin),
  );
  const brokerIssueRequests = requests.filter(
    (request) => request.origin === broker && request.path === "/issue",
  );
  check(
    "All three root submissions reach only the separate DEMO issuer",
    brokerIssueRequests.length === 3 &&
      brokerIssueRequests.every((request) => containsRoot(request.body)),
  );
  check(
    "No Avictria or GO request URL/body contains either root",
    mainRequests.every(
      (request) => !containsRoot(request.body) && !containsRoot(request.url),
    ),
  );
  check(
    "No captured browser console log contains either root",
    consoleMessages.every((message) => !containsRoot(message)),
  );

  const db = new DatabaseSync("data/avictria-demo.sqlite", { readOnly: true });
  const accountRows = [provider.user.id, client.user.id].map((id) =>
    db
      .prepare(
        "SELECT id,role,platform_vai,level,originating,masked_prior FROM accounts WHERE id=?",
      )
      .get(id),
  );
  check(
    "Both role records persist canonical platform numbers in actual database",
    accountRows.length === 2 &&
      accountRows.every(
        (row) =>
          /^[A-Z]{3}\d{5}$/.test(row.platform_vai) && row.level === "PRO",
      ),
  );
  check(
    "Both originating flags persist in actual database",
    accountRows[0].originating === 1 && accountRows[1].originating === 0,
  );
  check(
    "Both backend challenges were consumed",
    db
      .prepare(
        "SELECT count(*) n FROM vai_challenges WHERE user_id IN (?,?) AND consumed_at IS NOT NULL",
      )
      .get(provider.user.id, client.user.id).n === 2,
  );
  db.close();
  const databaseEvidence = [];
  for (const dbPath of ["data/avictria-demo.sqlite", "data/go-demo.sqlite"]) {
    const evidence = {
      path: dbPath,
      ...scanDatabase(dbPath),
      binaryRootHits: 0,
    };
    for (const suffix of ["", "-wal"]) {
      try {
        const bytes = await readFile(dbPath + suffix);
        evidence.binaryRootHits += roots.filter((root) =>
          bytes.includes(Buffer.from(root)),
        ).length;
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    check(
      `${dbPath}: zero root matches in rows and database/WAL bytes`,
      evidence.sqlRootHits === 0 && evidence.binaryRootHits === 0,
    );
    databaseEvidence.push(evidence);
  }
  const serverLogPaths = (process.env.AVICTRIA_SERVER_LOG ?? "")
      .split(",")
      .filter(Boolean),
    serverLogs = [];
  for (const logPath of serverLogPaths) {
    const content = await readFile(logPath, "utf8");
    const rootHits = roots.filter((root) => content.includes(root)).length;
    check(
      "Actual server log has zero root matches: " + logPath,
      rootHits === 0,
    );
    serverLogs.push({
      path: logPath,
      bytes: (await stat(logPath)).size,
      rootHits,
    });
  }
  check("No browser runtime errors", errors.length === 0);
  await writeFile(
    out + "/result.json",
    JSON.stringify(
      {
        mode: "DEMO",
        timestamp: new Date().toISOString(),
        checks,
        screenshots,
        accounts: accountRows,
        databases: databaseEvidence,
        transport: {
          observedMainOriginRequests: mainRequests.length,
          separateIssuerRootSubmissions: brokerIssueRequests.length,
          mainOriginRootHits: 0,
          browserConsoleRootHits: 0,
        },
        serverLogs,
        serverLogScan: serverLogPaths.length
          ? "Complete for supplied runtime logs"
          : "No server log file supplied; captured browser logs checked only",
        browserErrors: errors,
        liveCapabilities: {
          chainpass: "BLOCKED",
          payments: "BLOCKED",
          trurevu: "BLOCKED",
        },
      },
      null,
      2,
    ) + "\n",
  );
  await unlink(out + "/failure.json").catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  console.log(
    JSON.stringify({
      passed: checks.length,
      screenshots: screenshots.length,
      databaseRootHits: 0,
      mainOriginRootHits: 0,
      browserErrors: errors.length,
      serverLogsChecked: serverLogs.length,
    }),
  );
} catch (error) {
  failure = error;
  await writeFile(
    out + "/failure.json",
    JSON.stringify(
      {
        mode: "DEMO",
        timestamp: new Date().toISOString(),
        passedChecks: checks,
        failure: containsRoot(error.message)
          ? "Acceptance failed; message withheld because it contains a synthetic root"
          : error.message,
        browserErrors: errors,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await Promise.allSettled(contexts.map((context) => context.close()));
  await browser.close();
}
if (failure) throw failure;

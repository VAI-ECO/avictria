import { chromium } from "playwright";
import fs from "node:fs/promises";
const base = "http://127.0.0.1:5173",
  evidence = process.env.MEMBER_EVIDENCE_DIR || "docs/qa/member-ui";
await fs.mkdir(evidence, { recursive: true });
const run = Date.now().toString(),
  profileTitle =
    "DEMO member UI profile " +
    run.replace(/\d/g, (d) => String.fromCharCode(65 + Number(d))),
  reportText = "Synthetic report for member UI " + run,
  results = { run, checks: [], errors: [], requests: [] };
const browser = await chromium.launch({ headless: true });
const providerContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  }),
  clientContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  }),
  adminContext = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
const provider = await providerContext.newPage(),
  client = await clientContext.newPage(),
  admin = await adminContext.newPage();
for (const page of [provider, client, admin]) {
  page.on("pageerror", (e) => results.errors.push(e.message));
  page.on("response", (r) => {
    if (r.url().includes("/api/") && r.status() >= 400)
      results.requests.push({ url: r.url(), status: r.status() });
  });
}
async function screenshot(page, name) {
  await page.screenshot({ path: `${evidence}/${name}.png`, fullPage: true });
}
async function register(page, role, root) {
  const email = `member-ui-${role}-${run}@demo.test`;
  await page.goto(base + "/account");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByLabel("Account type").selectOption(role);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("DemoPass123!");
  await page.locator("form input[type=checkbox]").nth(0).check();
  await page.locator("form input[type=checkbox]").nth(1).check();
  await page
    .getByRole("button", { name: "Create DEMO account", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Your account", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Get my V.A.I. · DEMO", exact: true })
    .click();
  const frame = page.frameLocator("iframe");
  await frame.getByLabel("Synthetic 7-character root").fill(root);
  await frame
    .getByRole("button", { name: "Get my V.A.I. — DEMO", exact: true })
    .click();
  await page
    .getByText(
      "DEMO platform assertion attached. No real identity check occurred.",
      { exact: true },
    )
    .waitFor();
  const session = await (await page.request.get(base + "/api/session")).json();
  if (!session.user?.activeVai || !session.user.originating)
    throw Error("VAI attach or origination failed");
  results.checks.push({
    check: role + " registration through iframe",
    userId: session.user.id,
    platformVai: session.user.platformVai,
    originating: session.user.originating,
  });
  return session.user;
}
try {
  const pUser = await register(provider, "provider", "P" + run.slice(-6));
  await screenshot(provider, "provider-account");
  const cUser = await register(client, "client", "C" + run.slice(-6));
  await screenshot(client, "client-account");
  await provider.goto(base + "/dashboard");
  await provider
    .getByRole("heading", { name: "Your profile & privacy", exact: true })
    .waitFor();
  await provider
    .getByLabel("Display name", { exact: true })
    .fill("DEMO Member QA");
  await provider
    .getByLabel("Profile title", { exact: true })
    .fill(profileTitle);
  await provider
    .getByLabel("About", { exact: true })
    .fill("Synthetic provider listing used only for local functional checks.");
  await provider
    .getByRole("button", { name: "Submit profile for moderation", exact: true })
    .click();
  await provider.getByText(/Profile submitted: pending/).waitFor();
  let dashboard = await (
    await provider.request.get(base + "/api/dashboard")
  ).json();
  const mod = dashboard.moderation.find(
    (m) => m.payload.title === profileTitle,
  );
  if (!mod) throw Error("No persisted moderation row");
  results.checks.push({
    check: "Provider draft persisted in moderation",
    moderationId: mod.id,
    status: mod.status,
  });
  await screenshot(provider, "provider-moderation-pending");
  await admin.goto(base + "/account");
  await admin
    .getByRole("button", { name: "admin@demo.test", exact: true })
    .click();
  await admin
    .getByRole("button", { name: "Sign in", exact: true })
    .last()
    .click();
  await admin
    .getByRole("heading", { name: "Your account", exact: true })
    .waitFor();
  await admin.goto(base + "/admin");
  await admin
    .getByRole("heading", { name: "Review & manage", exact: true })
    .waitFor();
  const item = admin
    .locator("article.card")
    .filter({ has: admin.getByText(profileTitle, { exact: true }) });
  await item
    .getByLabel("Review note", { exact: true })
    .fill("Synthetic member UI acceptance review.");
  await item.getByRole("button", { name: "Approve", exact: true }).click();
  await admin.getByText("Review action recorded.", { exact: true }).waitFor();
  await screenshot(admin, "admin-approval");
  await provider.reload();
  await provider.getByLabel("Credits to add", { exact: true }).fill("100");
  await provider
    .getByRole("button", { name: "Add DEMO credits", exact: true })
    .click();
  await provider
    .getByText("DEMO credits added; no payment was processed.", { exact: true })
    .waitFor();
  const sponsor = provider
    .locator("section")
    .filter({
      has: provider.getByRole("heading", {
        name: "Sponsor your listing",
        exact: true,
      }),
    });
  await sponsor.locator("fieldset input[type=checkbox]").nth(0).check();
  await sponsor.locator("fieldset input[type=checkbox]").nth(1).check();
  await sponsor
    .getByRole("button", { name: "Place DEMO listing", exact: true })
    .click();
  await provider
    .getByText("DEMO placement saved for the selected cities.", { exact: true })
    .waitFor();
  dashboard = await (
    await provider.request.get(base + "/api/dashboard")
  ).json();
  const firstExpiry = dashboard.placements[0].expiresAt;
  await screenshot(provider, "provider-placement");
  const placementCard = provider
    .locator("section")
    .filter({
      has: provider.getByRole("heading", {
        name: "Your placements",
        exact: true,
      }),
    })
    .locator(".card")
    .first();
  await placementCard.locator("fieldset input[type=checkbox]").nth(0).uncheck();
  await placementCard.locator("fieldset input[type=checkbox]").nth(2).check();
  await provider
    .getByRole("button", { name: "Renew full DEMO term", exact: true })
    .click();
  await provider
    .getByText("DEMO placement renewed; remaining time preserved.", {
      exact: true,
    })
    .waitFor();
  dashboard = await (
    await provider.request.get(base + "/api/dashboard")
  ).json();
  if (Date.parse(dashboard.placements[0].expiresAt) <= Date.parse(firstExpiry))
    throw Error("Renewal lost time");
  results.checks.push({
    check: "DEMO wallet, multi-city placement and early renewal persisted",
    balance: dashboard.wallet.balance,
    placement: dashboard.placements[0],
  });
  await client.goto(base + "/chat?to=" + pUser.id);
  await client
    .getByRole("heading", { name: pUser.platformVai, exact: true })
    .waitFor();
  await client
    .getByLabel("Message", { exact: true })
    .fill("Hello from the synthetic client.");
  await client
    .getByRole("button", { name: "Send message", exact: true })
    .click();
  await client
    .getByText("Message saved to this DEMO conversation.", { exact: true })
    .waitFor();
  await client.reload();
  await client
    .getByText("Hello from the synthetic client.", { exact: true })
    .waitFor();
  await provider.goto(base + "/chat?to=" + cUser.id);
  await provider
    .getByRole("heading", { name: cUser.platformVai, exact: true })
    .waitFor();
  await provider
    .getByLabel("Message", { exact: true })
    .fill("Reply from the synthetic provider.");
  await provider
    .getByRole("button", { name: "Send message", exact: true })
    .click();
  await provider
    .getByText("Message saved to this DEMO conversation.", { exact: true })
    .waitFor();
  await screenshot(provider, "provider-chat-screening");
  await client
    .getByLabel("Message", { exact: true })
    .fill("Contact me at person@example.test");
  await client
    .getByRole("button", { name: "Send message", exact: true })
    .click();
  await client.getByRole("alert").filter({ hasText: "blocked" }).waitFor();
  results.checks.push({
    check: "Chat persists refresh and contact filter rejected email",
  });
  await client
    .getByText("Share a one-time location snapshot", { exact: true })
    .click();
  await client.getByLabel("Latitude", { exact: true }).fill("10");
  await client.getByLabel("Longitude", { exact: true }).fill("20");
  await client
    .getByRole("button", { name: "Preview location", exact: true })
    .click();
  await client.getByText("Location preview", { exact: true }).waitFor();
  if (
    await client
      .getByRole("button", { name: "Send this location", exact: true })
      .isEnabled()
  )
    throw Error("Location sharing enabled without consent");
  await client
    .getByLabel("I permit sending this one-time location to this member.")
    .check();
  await client
    .getByRole("button", { name: "Send this location", exact: true })
    .click();
  await client
    .getByText("One-time location snapshot saved.", { exact: true })
    .waitFor();
  await screenshot(client, "chat-location");
  const threads = await (
    await client.request.get(base + "/api/chat/threads")
  ).json();
  const conversation = await (
    await client.request.get(
      base + "/api/chat/threads/" + threads.threads[0].id,
    )
  ).json();
  results.checks.push({
    check: "Location preview and explicit consent saved",
    threadId: threads.threads[0].id,
    messages: conversation.messages,
  });
  await client
    .getByText("Block or report this member", { exact: true })
    .click();
  await client.getByLabel("Report details", { exact: true }).fill(reportText);
  await client
    .getByRole("button", { name: "Send report", exact: true })
    .click();
  await client
    .getByText("Report saved to the DEMO moderation queue.", { exact: true })
    .waitFor();
  await client
    .getByRole("button", { name: "Block member", exact: true })
    .click();
  await client
    .getByText("Member blocked privately.", { exact: true })
    .waitFor();
  results.checks.push({ check: "Block and report saved from Chat" });
  await admin.reload();
  await admin.getByRole("button", { name: "Reports", exact: true }).click();
  const reportItem = admin
    .locator("article.card")
    .filter({ hasText: reportText });
  await reportItem
    .getByLabel("Review note", { exact: true })
    .fill("Reviewed local synthetic report.");
  await reportItem
    .getByRole("button", { name: "Resolved", exact: true })
    .click();
  await admin.getByText("Review action recorded.", { exact: true }).waitFor();
  await screenshot(admin, "admin-report-review");
  await admin
    .getByRole("button", { name: "Configuration", exact: true })
    .click();
  await admin
    .getByRole("button", { name: "Save DEMO configuration", exact: true })
    .click();
  await admin.getByText("DEMO configuration saved.", { exact: true }).waitFor();
  results.checks.push({
    check: "Admin report review and unchanged config roundtrip",
  });
  await provider.goto(base + "/dashboard");
  await provider.getByText("Reserved coverage", { exact: true }).waitFor();
  await screenshot(provider, "provider-renewal-preserved");
  await admin.getByRole("button", { name: "Members", exact: true }).click();
  const lapseRow = admin.getByRole("row").filter({ hasText: cUser.email });
  await lapseRow
    .getByRole("button", { name: "Lapse DEMO V.A.I.", exact: true })
    .click();
  await admin.getByText("DEMO member lapsed.", { exact: true }).waitFor();
  await client.goto(base + "/account");
  await client.getByText("V.A.I. inactive", { exact: true }).waitFor();
  await screenshot(client, "lapsed-account");
  await client.goto(base + "/chat");
  await client
    .getByRole("heading", { name: "Connect an active V.A.I.", exact: true })
    .waitFor();
  await screenshot(client, "lapsed-chat-gate");
  results.checks.push({ check: "Lapsed V.A.I. removed badge and gated Chat" });
  await lapseRow
    .getByRole("button", { name: "Reactivate DEMO V.A.I.", exact: true })
    .click();
  await admin.getByText("DEMO member reactivated.", { exact: true }).waitFor();
  await client.setViewportSize({ width: 390, height: 844 });
  await client.goto(base + "/account");
  await screenshot(client, "account-mobile");
  const overflow = await client.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  );
  if (overflow) throw Error("Member account mobile horizontal overflow");
  results.checks.push({
    check: "Member account phone width has no horizontal overflow",
  });
  results.ok = true;
} catch (e) {
  results.ok = false;
  results.failure = e.message;
  await screenshot(provider, "failure-provider").catch(() => {});
  await screenshot(client, "failure-client").catch(() => {});
  await screenshot(admin, "failure-admin").catch(() => {});
}
await fs.writeFile(
  evidence + "/results.json",
  JSON.stringify(results, null, 2),
);
console.log(
  JSON.stringify(
    {
      ok: results.ok,
      checks: results.checks.length,
      failure: results.failure,
      errors: results.errors,
      requests: results.requests,
    },
    null,
    2,
  ),
);
await browser.close();
if (!results.ok) process.exitCode = 1;

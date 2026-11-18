import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";

const out = "outputs/qa/public";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const failures = [],
  checks = [];
page.on("pageerror", (e) => failures.push(e.message));
const base = "http://127.0.0.1:5173";
const shot = (name) =>
  page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
const go = async (path) => {
  await page.goto(base + path);
  await page.waitForLoadState("networkidle");
};
const check = (name, condition) => {
  assert(condition, name);
  checks.push(name);
};
try {
  await go("/");
  check(
    "Home renders",
    await page.getByRole("heading", { name: /Connection starts/ }).isVisible(),
  );
  check(
    "Home has synthetic profile cards",
    (await page.locator(".profile-card").count()) === 8,
  );
  await shot("home-desktop-light");
  await page.getByRole("button", { name: "Use dark mode" }).click();
  check(
    "Dark mode toggles",
    (await page.locator("html").getAttribute("data-theme")) === "dark",
  );
  await shot("home-desktop-dark");
  await page.reload();
  check(
    "Theme persists",
    (await page.locator("html").getAttribute("data-theme")) === "dark",
  );
  await page.getByRole("button", { name: "Use light mode" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await go("/");
  check(
    "Mobile home no horizontal overflow",
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await shot("home-mobile-light");
  await go("/search");
  check(
    "Mobile search no horizontal overflow",
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await shot("search-mobile");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await go("/search");
  const count = await page.locator(".profile-card").count();
  check("Search initial results populated", count > 0);
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  await page.waitForTimeout(100);
  check("Search paginates", await page.getByText(/^Page 2 of /).isVisible());
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByLabel("Location", { exact: true }).selectOption("new-york");
  await page.getByRole("button", { name: "Show profiles" }).click();
  await page.waitForTimeout(100);
  check("City filter works", (await page.locator(".profile-card").count()) > 0);
  await shot("search-desktop-filtered");
  await go("/locations");
  const cityLink = page
    .locator(".city-links a")
    .filter({ hasText: "New York" })
    .first();
  const href = await cityLink.getAttribute("href");
  await cityLink.click();
  await page.waitForLoadState("networkidle");
  check(
    "City page works",
    await page.getByRole("heading", { name: "New York profiles" }).isVisible(),
  );
  check(
    "City canonical",
    (await page.locator("link[rel=canonical]").getAttribute("href")) ===
      base + href,
  );
  await shot("city-directory");
  await page.locator(".profile-name").first().click();
  await page.waitForLoadState("networkidle");
  check(
    "Profile shows no local review writer",
    (await page
      .getByRole("heading", { name: "TruRevu", exact: true })
      .isVisible()) &&
      (await page.locator("form textarea[name=review]").count()) === 0,
  );
  check(
    "Profile synthetic label",
    await page.getByText("SYNTHETIC DEMO · IMAGE PLACEHOLDER").isVisible(),
  );
  await shot("profile-desktop");
  await go("/category/vip");
  check(
    "Category works",
    await page.getByRole("heading", { name: "Vip profiles" }).isVisible(),
  );
  await go("/categories/vip");
  check(
    "Sitemap category alias works",
    await page.getByRole("heading", { name: "Vip profiles" }).isVisible(),
  );
  await go("/faq");
  await page.locator("summary").first().click();
  check(
    "FAQ expands answer",
    await page.locator("details[open] p").first().isVisible(),
  );
  await go("/");
  await page
    .locator(".newsletter input[type=email]")
    .fill("public-browser@demo.test");
  await page.locator(".newsletter button").click();
  await page
    .getByText("Saved to the local DEMO newsletter list. No email was sent.")
    .waitFor();
  await go("/report-trafficking");
  await page
    .getByLabel("What would you like to report?")
    .fill("Synthetic browser acceptance report. No real person or event.");
  await page.getByRole("button", { name: /Submit priority report/ }).click();
  await page
    .getByText(
      "Priority report saved. It is available in the local admin queue.",
    )
    .waitFor();
  await shot("priority-report-persisted");
  const db = new DatabaseSync("data/avictria-demo.sqlite", { readOnly: true });
  check(
    "Newsletter database effect",
    db
      .prepare(
        "SELECT count(*) n FROM leads WHERE email='public-browser@demo.test'",
      )
      .get().n > 0,
  );
  check(
    "Trafficking priority database effect",
    db
      .prepare(
        "SELECT count(*) n FROM reports WHERE type='trafficking' AND priority='priority' AND details LIKE 'Synthetic browser acceptance report%'",
      )
      .get().n > 0,
  );
  db.close();
  const sitemap = await (await page.request.get(base + "/sitemap.xml")).text();
  check(
    "Sitemap present",
    sitemap.includes("/profile/demo-aster") && sitemap.includes("/locations"),
  );
  check(
    "Robots private",
    (await (await page.request.get(base + "/robots.txt")).text()).includes(
      "Disallow: /",
    ),
  );
  check("No browser runtime errors", failures.length === 0);
  await writeFile(
    out + "/result.json",
    JSON.stringify(
      { mode: "DEMO", checks, failures, timestamp: new Date().toISOString() },
      null,
      2,
    ) + "\n",
  );
  console.log(JSON.stringify({ passed: checks.length, checks, failures }));
} finally {
  await browser.close();
}

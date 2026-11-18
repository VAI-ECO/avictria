import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app.mjs";
import { createDemoBroker } from "../packages/vai-platform-kit/chainpass/demo-broker.mjs";
import { contactFlags, moderationFlags } from "../shared/sites/policy.mjs";

const ORIGIN = "http://127.0.0.1:5173",
  DAY = 86400000;
async function fixture(options = {}) {
  const codes = new Map();
  let time = Date.parse("2026-11-18T12:00:00Z");
  const app = createApp({
    dbPath: ":memory:",
    appOrigin: ORIGIN,
    now: () => time,
    verifyAssertion: async (code) => {
      if (!codes.has(code)) throw Error("No such synthetic code");
      return codes.get(code);
    },
    ...options,
  });
  await new Promise((resolve, reject) => {
    app.server.once("error", reject);
    app.server.listen(0, "127.0.0.1", resolve);
  });
  const origin = `http://127.0.0.1:${app.server.address().port}`;
  function client() {
    let cookie = "";
    return {
      get cookie() {
        return cookie;
      },
      async call(path, { method = "GET", data, headers = {} } = {}) {
        const res = await fetch(origin + path, {
          method,
          headers: {
            Origin: ORIGIN,
            ...(cookie ? { Cookie: cookie } : {}),
            ...(data ? { "Content-Type": "application/json" } : {}),
            ...headers,
          },
          body: data ? JSON.stringify(data) : undefined,
        });
        const raw = res.headers.getSetCookie();
        if (raw.length)
          cookie = [cookie, ...raw.map((c) => c.split(";")[0])]
            .filter(Boolean)
            .join("; ");
        let value;
        try {
          value = await res.json();
        } catch {
          value = null;
        }
        return { status: res.status, data: value, headers: res.headers };
      },
      async login(email) {
        const r = await this.call("/api/auth/login", {
          method: "POST",
          data: { email, password: "DemoPass123!" },
        });
        assert.equal(r.status, 200);
        return r.data.user;
      },
    };
  }
  async function attach(
    c,
    { vai = "TST12345", originating = true, ...override } = {},
  ) {
    const challenge = (await c.call("/api/vai/challenge")).data.challenge;
    const code = `code-${Math.random()}`;
    codes.set(code, {
      mode: "DEMO",
      siteId: "avictria",
      challenge,
      platformVai: vai,
      level: "PRO",
      activeUntil: new Date(time + 365 * DAY).toISOString(),
      originatingPlatform: originating,
      maskedPriorVais: ["XXX-XX987"],
      ...override,
    });
    return c.call("/api/vai/attach", { method: "POST", data: { code } });
  }
  return {
    ...app,
    client,
    attach,
    codes,
    origin,
    advance: (n) => {
      time += n;
    },
    time: () => time,
  };
}

test("visitor directory, filters, privacy, canonical metadata and DEMO boundaries", async () => {
  const f = await fixture();
  try {
    const c = f.client(),
      boot = await c.call("/api/bootstrap");
    assert.equal(boot.status, 200);
    assert.equal(boot.data.mode, "DEMO");
    assert.equal(boot.data.session, null);
    assert.equal(boot.data.cities.length, 6);
    assert.equal(boot.data.categories.length, 4);
    assert(boot.data.faqs.every((x) => x.answer.length));
    let r = await c.call("/api/search");
    assert.equal(r.data.total, 20);
    assert.equal(r.data.pageSize, 6);
    assert.equal(r.data.pages, 4);
    assert(r.data.profiles.every((p) => p.mode === "DEMO" && p.activeVai));
    assert.equal(r.data.profiles[0].sponsored, true);
    const pages = await c.call("/api/search?page=2");
    assert(
      !pages.data.profiles.some((p) =>
        r.data.profiles.some((a) => a.id === p.id),
      ),
    );
    for (const [query, predicate] of [
      ["gender=Male", (p) => p.gender === "Male"],
      ["minRate=220&maxRate=280", (p) => p.rate >= 220 && p.rate <= 280],
      ["category=vip", (p) => p.categories.includes("vip")],
      [
        "catersTo=Couples",
        (p) => p.catersTo.includes("All") || p.catersTo.includes("Couples"),
      ],
      ["available=true", (p) => p.available],
      ["booking=true", (p) => p.bookingLinked],
      [
        "city=miami&touring=true&tourDate=2026-11-20",
        (p) => p.touring.some((t) => t.cityId === "miami"),
      ],
      ["hasReviews=true&minScore=4.5", (p) => p.reviewCount && p.score >= 4.5],
    ]) {
      r = await c.call("/api/search?" + query);
      assert.equal(r.status, 200, query);
      assert(r.data.profiles.length, query);
      assert(r.data.profiles.every(predicate), query);
    }
    assert.equal((await c.call("/api/search?ethnicity=unknown")).data.total, 0);
    assert.equal((await c.call("/api/search?page=-1")).status, 400);
    const p = (await c.call("/api/profile/demo-aster")).data.profile;
    assert.equal(p.rate, null);
    assert.equal(p.score, null);
    assert.equal(p.reviewCount, 0);
    assert.equal(p.reviews.length, 0);
    assert.equal(p.platformVai, "DMO-10001");
    assert(!("email" in p));
    const xml = await fetch(f.origin + "/sitemap.xml");
    assert.equal(xml.status, 200);
    const sitemap = await xml.text();
    assert(sitemap.includes("/escorts/united-states/new-york/new-york"));
    assert(!sitemap.includes("ethnicity"));
    assert.equal(xml.headers.get("x-robots-tag"), "noindex, nofollow");
    const robots = await fetch(f.origin + "/robots.txt");
    assert((await robots.text()).includes("Disallow: /"));
    assert.equal(
      (await c.call("/api/reviews", { method: "POST", data: { score: 5 } }))
        .status,
      404,
    );
  } finally {
    await f.close();
  }
});

test("signup uses a bound single-use simulated assertion; root never enters DB, canonical VAI does", async () => {
  const f = await fixture();
  try {
    const c = f.client(),
      root = "TSTR00T";
    const reg = await c.call("/api/auth/register", {
      method: "POST",
      data: {
        email: "new-provider@demo.test",
        password: "synthetic-password-123",
        role: "provider",
        acceptTerms: true,
        acceptPrivacy: true,
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.activeVai, false);
    assert.equal(reg.data.user.platformVai, null);
    assert.match(reg.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
    const id = reg.data.user.id;
    assert.equal(
      (await c.call("/api/profile", { method: "POST", data: {} })).status,
      403,
    );
    assert.equal(
      (
        await c.call("/api/wallet/topup", {
          method: "POST",
          data: { amount: 50 },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await c.call("/api/chat/threads", {
          method: "POST",
          data: { targetUserId: "provider-1" },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await c.call("/api/vai/attach", {
          method: "POST",
          data: { root, code: "fake" },
        })
      ).status,
      400,
    );
    let r = await f.attach(c);
    assert.equal(r.status, 200);
    assert.equal(r.data.user.platformVai, "TST-12345");
    assert.equal(r.data.user.activeVai, true);
    const row = f.db.prepare("SELECT * FROM accounts WHERE id=?").get(id);
    assert.equal(row.platform_vai, "TST12345");
    assert.equal(row.originating, 1);
    assert.equal(row.masked_prior, '["XXX-XX987"]');
    assert(!row.password_hash.includes("synthetic-password"));
    r = await f.attach(c, { vai: "NEW54321" });
    assert.equal(r.status, 409);
    r = await f.attach(c, { originating: false });
    assert.equal(r.status, 409);
    r = await f.attach(c, { activeUntil: "invalid" });
    assert.equal(r.status, 401);
    const challenge = (await c.call("/api/vai/challenge")).data.challenge;
    f.codes.set("used", {
      mode: "DEMO",
      siteId: "avictria",
      challenge,
      platformVai: "TST12345",
      level: "PRO",
      activeUntil: new Date(f.time() + DAY).toISOString(),
      originatingPlatform: true,
      maskedPriorVais: [],
    });
    assert.equal(
      (
        await c.call("/api/vai/attach", {
          method: "POST",
          data: { code: "used" },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await c.call("/api/vai/attach", {
          method: "POST",
          data: { code: "used" },
        })
      ).status,
      401,
    );
    const allTables = f.db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((x) => x.name);
    const dump = allTables
      .map((t) => JSON.stringify(f.db.prepare(`SELECT * FROM ${t}`).all()))
      .join("\n");
    assert(!dump.includes(root));
    assert(!dump.includes(c.cookie.split("=")[1]));
    const outsider = f.client();
    await outsider.login("outsider@demo.test");
    assert.equal(
      (
        await outsider.call("/api/vai/attach", {
          method: "POST",
          data: { code: "used" },
        })
      ).status,
      401,
    );
    const noConsent = f.client();
    assert.equal(
      (
        await noConsent.call("/api/auth/register", {
          method: "POST",
          data: {
            email: "bad@demo.test",
            password: "password-12345",
            role: "admin",
            acceptTerms: true,
            acceptPrivacy: true,
          },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await c.call("/api/auth/login", {
          method: "POST",
          data: { email: "provider@demo.test", password: "DemoPass123!" },
          headers: { Origin: "https://outside.invalid" },
        })
      ).status,
      403,
    );
    const valid = f.db
      .prepare(
        "SELECT platform_vai FROM accounts WHERE platform_vai IS NOT NULL",
      )
      .all();
    assert(valid.every((u) => /^[A-Z]{3}\d{5}$/.test(u.platform_vai)));
  } finally {
    await f.close();
  }
});

test("wallet, immutable test quotes, sponsored city entitlement, early renewal and reminders persist", async () => {
  const dir = mkdtempSync(join(tmpdir(), "avictria-backend-")),
    dbPath = join(dir, "demo.sqlite");
  let f = await fixture({ dbPath });
  try {
    const c = f.client(),
      admin = f.client();
    await c.login("provider@demo.test");
    await admin.login("admin@demo.test");
    let r = await c.call("/api/wallet/topup", {
      method: "POST",
      data: { amount: 4 },
    });
    assert.equal(r.status, 400);
    await admin.call("/api/admin/config", {
      method: "POST",
      data: { creditsPerDollar: 2, cityCost: 12, termDays: 7, reminderDays: 2 },
    });
    r = await c.call("/api/wallet/topup", {
      method: "POST",
      data: { amount: 100 },
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.wallet.balance, 100);
    assert.equal(r.data.receipt.cashMoved, false);
    assert.equal(r.data.receipt.dollarQuote, 50);
    assert.equal(
      f.db.prepare("SELECT dollar_quote FROM payment_receipts").get()
        .dollar_quote,
      50,
    );
    const old = f.db
      .prepare("SELECT * FROM placements WHERE user_id=?")
      .get("provider-1");
    r = await c.call(`/api/placements/${old.id}/renew`, {
      method: "POST",
      data: { cityIds: ["chicago", "miami"] },
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.wallet.balance, 76);
    assert.equal(
      Date.parse(r.data.placement.expiresAt) - Date.parse(old.expires_at),
      7 * DAY,
    );
    assert.deepEqual(r.data.placement.cityIds, ["new-york"]);
    assert.deepEqual(r.data.placement.nextCityIds, ["chicago", "miami"]);
    assert(
      (await c.call("/api/search?city=new-york")).data.profiles.some(
        (p) => p.id === "profile-1" && p.sponsored,
      ),
    );
    assert(
      !(await c.call("/api/search?city=chicago")).data.profiles.some(
        (p) => p.id === "profile-1",
      ),
    );
    await c.call("/api/metrics", {
      method: "POST",
      data: { profileId: "profile-1", cityId: "new-york", kind: "impression" },
    });
    await c.call("/api/metrics", {
      method: "POST",
      data: { profileId: "profile-1", cityId: "new-york", kind: "click" },
    });
    assert.equal(f.db.prepare("SELECT COUNT(*) n FROM metrics").get().n, 2);
    await c.call("/api/metrics", {
      method: "POST",
      data: { profileId: "profile-1", cityId: "new-york", kind: "click" },
    });
    assert.equal(f.db.prepare("SELECT COUNT(*) n FROM metrics").get().n, 2);
    f.advance(5 * DAY + 1);
    r = await c.call(
      "/api/search?city=chicago&state=illinois&country=united-states",
    );
    assert(r.data.profiles.some((p) => p.id === "profile-1" && p.sponsored));
    assert(
      !(await c.call("/api/search?city=new-york")).data.profiles.some(
        (p) => p.id === "profile-1" && p.sponsored,
      ),
    );
    f.advance(5 * DAY);
    assert.equal(f.processReminders(), 1);
    assert.equal(f.processReminders(), 0);
    assert.equal(f.db.prepare("SELECT COUNT(*) n FROM reminders").get().n, 1);
    const ledger = f.db
      .prepare("SELECT sum(delta) balance FROM wallet_entries WHERE user_id=?")
      .get("provider-1").balance;
    assert.equal(ledger, 76);
    await f.close();
    f = await fixture({ dbPath });
    assert.equal(
      f.db
        .prepare(
          "SELECT sum(delta) balance FROM wallet_entries WHERE user_id=?",
        )
        .get("provider-1").balance,
      76,
    );
    assert.equal(
      f.db.prepare("SELECT count(*) n FROM placement_terms").get().n,
      2,
    );
    assert.equal(
      f.db.prepare("SELECT dollar_quote FROM payment_receipts").get()
        .dollar_quote,
      50,
    );
  } finally {
    await f.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("chat persists pair threads, enforces participants/sender, contact filtering, location consent, private blocks", async () => {
  const f = await fixture();
  try {
    const client = f.client(),
      provider = f.client(),
      outsider = f.client(),
      admin = f.client();
    await client.login("client@demo.test");
    await provider.login("provider@demo.test");
    await outsider.login("outsider@demo.test");
    await admin.login("admin@demo.test");
    let r = await client.call("/api/chat/threads", {
      method: "POST",
      data: { targetUserId: "provider-1" },
    });
    assert.equal(r.status, 201);
    const id = r.data.thread.id;
    assert.equal(
      (
        await client.call("/api/chat/threads", {
          method: "POST",
          data: { targetUserId: "provider-1" },
        })
      ).data.thread.id,
      id,
    );
    assert.equal((await outsider.call(`/api/chat/threads/${id}`)).status, 404);
    assert.equal(
      (
        await client.call("/api/chat/threads/wrong/messages", {
          method: "POST",
          data: { text: "hello" },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await client.call(`/api/chat/threads/${id}/messages`, {
          method: "POST",
          data: { text: "Hello", senderId: "provider-1" },
        })
      ).status,
      400,
    );
    for (const t of [
      "Call 212-555-0100",
      "a@example.com",
      "@hello_user",
      "Instagram: hello_user",
      "2\u200b1\u200b2\u200b5\u200b5\u200b5\u200b0\u200b1\u200b0\u200b0",
    ])
      assert.equal(
        (
          await client.call(`/api/chat/threads/${id}/messages`, {
            method: "POST",
            data: { text: t },
          })
        ).status,
        422,
        t,
      );
    r = await client.call(`/api/chat/threads/${id}/messages`, {
      method: "POST",
      data: { text: "Hello, are you available for a conversation?" },
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.message.senderId, "client-1");
    assert.equal((await provider.call("/api/chat/threads")).data.unread, 1);
    await provider.call(`/api/chat/threads/${id}/read`, {
      method: "POST",
      data: {},
    });
    assert.equal((await provider.call("/api/chat/threads")).data.unread, 0);
    await client.call(`/api/chat/threads/${id}/messages`, {
      method: "POST",
      data: { text: "Thank you." },
    });
    assert.equal(
      (await provider.call("/api/chat/threads")).data.unread,
      1,
      "Same-millisecond messages still become unread",
    );
    r = await provider.call(`/api/chat/threads/${id}`);
    assert.equal(r.data.messages.length, 2);
    assert(r.data.other.reviewCount > 0);
    assert(!("email" in r.data.other));
    assert(!("readAt" in r.data.messages[0]));
    assert.equal(
      (
        await client.call(`/api/chat/threads/${id}/messages`, {
          method: "POST",
          data: { location: { latitude: 40, longitude: -73 }, consent: true },
        })
      ).status,
      403,
    );
    const preview = (
      await client.call(`/api/chat/threads/${id}/location-preview`, {
        method: "POST",
        data: { latitude: 40, longitude: -73 },
      })
    ).data;
    assert.equal(
      (
        await client.call(`/api/chat/threads/${id}/messages`, {
          method: "POST",
          data: {
            location: { latitude: 41, longitude: -73 },
            previewToken: preview.previewToken,
            consent: true,
          },
        })
      ).status,
      403,
    );
    r = await client.call(`/api/chat/threads/${id}/messages`, {
      method: "POST",
      data: {
        location: preview.location,
        previewToken: preview.previewToken,
        consent: true,
      },
    });
    assert.equal(r.status, 201);
    assert.deepEqual(r.data.message.location, { latitude: 40, longitude: -73 });
    assert.equal(
      (
        await client.call(`/api/chat/threads/${id}/messages`, {
          method: "POST",
          data: {
            location: preview.location,
            previewToken: preview.previewToken,
            consent: true,
          },
        })
      ).status,
      403,
    );
    await provider.call("/api/blocks", {
      method: "POST",
      data: { targetUserId: "client-1" },
    });
    r = await client.call(`/api/chat/threads/${id}`);
    assert.equal(
      r.data.thread.blocked,
      false,
      "Other person never receives block notice",
    );
    assert.equal(
      (
        await client.call(`/api/chat/threads/${id}/messages`, {
          method: "POST",
          data: { text: "Hello again" },
        })
      ).data.code,
      "CONVERSATION_UNAVAILABLE",
    );
    await provider.call("/api/blocks/client-1", { method: "DELETE" });
    assert.equal(
      (
        await client.call(`/api/chat/threads/${id}/messages`, {
          method: "POST",
          data: { text: "A fresh message" },
        })
      ).status,
      201,
    );
    await admin.call("/api/admin/members/provider-1", {
      method: "POST",
      data: { active: false },
    });
    assert.equal(
      (await provider.call(`/api/chat/threads/${id}`)).data.other.score,
      null,
    );
    assert.equal(
      (
        await provider.call(`/api/chat/threads/${id}/messages`, {
          method: "POST",
          data: { text: "No active credential" },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await provider.call("/api/blocks", {
          method: "POST",
          data: { targetUserId: "client-1" },
        })
      ).status,
      201,
      "Blocking remains free after lapse",
    );
    const count = f.db
      .prepare("SELECT count(*) n FROM messages WHERE thread_id=?")
      .get(id).n;
    assert.equal(count, 4);
  } finally {
    await f.close();
  }
});

test("lapsed identity removes all listing/badge/advertising eligibility and protected review visibility", async () => {
  const f = await fixture();
  try {
    const provider = f.client(),
      admin = f.client();
    await provider.login("provider@demo.test");
    await admin.login("admin@demo.test");
    const before = (await provider.call("/api/profile/demo-aster")).data
      .profile;
    assert(before.activeVai);
    assert(before.reviews.length);
    assert.equal(Object.keys(before.reviews[0].ratings).length, 4);
    assert(!("hygiene" in before.reviews[0].ratings));
    await admin.call("/api/admin/members/provider-1", {
      method: "POST",
      data: { active: false },
    });
    assert.equal(
      (await provider.call("/api/session")).data.user.activeVai,
      false,
    );
    assert.equal((await provider.call("/api/profile/demo-aster")).status, 404);
    assert(
      !(await provider.call("/api/search?verified=false")).data.profiles.some(
        (p) => p.id === "profile-1",
      ),
    );
    assert.equal(
      (
        await provider.call("/api/wallet/topup", {
          method: "POST",
          data: { amount: 100 },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await provider.call("/api/placements", {
          method: "POST",
          data: { cityIds: ["new-york"] },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await provider.call("/api/profile", {
          method: "POST",
          data: { title: "Update" },
        })
      ).status,
      403,
    );
  } finally {
    await f.close();
  }
});

test("moderation holds all public contact content; admin actions, CMS/config and reports have DB proof", async () => {
  const f = await fixture();
  try {
    const provider = f.client(),
      admin = f.client(),
      visitor = f.client();
    await provider.login("provider@demo.test");
    await admin.login("admin@demo.test");
    let r = await provider.call("/api/profile", {
      method: "POST",
      data: { name: "Call 212-555-0100" },
    });
    assert.equal(r.status, 202);
    assert(r.data.flags.includes("phone"));
    const flagged = r.data.moderationId;
    assert.equal(
      f.db.prepare("SELECT status FROM moderation WHERE id=?").get(flagged)
        .status,
      "pending",
    );
    assert.equal(
      f.db
        .prepare("SELECT name FROM profiles WHERE user_id=?")
        .get("provider-1").name,
      "DEMO Aster",
    );
    assert.equal(
      (
        await admin.call(`/api/admin/moderation/${flagged}`, {
          method: "POST",
          data: { action: "approve", note: "Attempt to publish flagged name" },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await admin.call(`/api/admin/moderation/${flagged}`, {
          method: "POST",
          data: { action: "reject", note: "Remove contact details" },
        })
      ).status,
      200,
    );
    r = await provider.call("/api/profile", {
      method: "POST",
      data: {
        title: "A revised DEMO profile",
        externalReviews: [
          {
            url: "https://example.com/review",
            caption: "Separate external reference",
          },
        ],
      },
    });
    assert.equal(r.status, 202);
    assert.equal(r.data.flags.length, 0);
    const before = (await provider.call("/api/profile/demo-aster")).data.profile
      .score;
    assert.equal(
      (
        await provider.call("/api/profile", {
          method: "POST",
          data: {
            externalReviews: [
              {
                url: "https://wa.me/12125550100",
                caption: "Pretending this is a review",
              },
            ],
          },
        })
      ).status,
      400,
      "External references cannot become off-site contact shortcuts",
    );
    assert.equal(
      (
        await admin.call(`/api/admin/moderation/${r.data.moderationId}`, {
          method: "POST",
          data: { action: "approve", note: "Synthetic edit reviewed" },
        })
      ).status,
      200,
    );
    r = await provider.call("/api/profile/demo-aster");
    assert.equal(r.data.profile.title, "A revised DEMO profile");
    assert.equal(r.data.profile.score, before);
    r = await visitor.call("/api/reports", {
      method: "POST",
      data: {
        type: "trafficking",
        details: "Synthetic priority report for testing only.",
        targetUserId: "provider-1",
      },
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.priority, "priority");
    const reportId = r.data.id;
    assert.equal(
      f.db.prepare("SELECT priority FROM reports WHERE id=?").get(reportId)
        .priority,
      "priority",
    );
    await admin.call(`/api/admin/reports/${reportId}`, {
      method: "POST",
      data: { action: "investigating", note: "Synthetic report triaged" },
    });
    assert.equal(
      f.db.prepare("SELECT action_note FROM reports WHERE id=?").get(reportId)
        .action_note,
      "Synthetic report triaged",
    );
    assert.equal((await visitor.call("/api/admin")).status, 401);
    assert.equal((await provider.call("/api/admin")).status, 403);
    await admin.call("/api/admin/config", {
      method: "POST",
      data: { verifiedDefault: false, cityCost: 25 },
    });
    assert.equal(
      JSON.parse(
        f.db.prepare("SELECT value FROM config WHERE key=?").get("cityCost")
          .value,
      ),
      25,
    );
    await admin.call("/api/admin/cities", {
      method: "POST",
      data: {
        id: "boston",
        name: "Boston",
        country: "United States",
        state: "Massachusetts",
      },
    });
    assert.equal(
      f.db.prepare("SELECT name FROM cities WHERE id=?").get("boston").name,
      "Boston",
    );
    await admin.call("/api/admin/categories", {
      method: "POST",
      data: { id: "social", name: "Social", description: "Synthetic category" },
    });
    assert(f.db.prepare("SELECT * FROM categories WHERE id=?").get("social"));
    r = await admin.call("/api/admin/cms", {
      method: "POST",
      data: {
        kind: "blog",
        slug: "demo-post",
        title: "DEMO post",
        body: "Synthetic editorial content",
        published: true,
      },
    });
    assert.equal(r.status, 201);
    assert(f.db.prepare("SELECT * FROM cms WHERE slug=?").get("demo-post"));
    assert.equal(
      (
        await admin.call("/api/admin/cms", {
          method: "POST",
          data: {
            kind: "legal",
            slug: "pending",
            title: "Pending terms",
            body: "[COPY PENDING]",
            published: true,
          },
        })
      ).status,
      409,
    );
    for (const kind of ["newsletter", "partnership", "support"]) {
      r = await visitor.call("/api/leads", {
        method: "POST",
        data: {
          kind,
          email: "test@demo.test",
          name: "DEMO enquiry",
          message: "Synthetic enquiry",
        },
      });
      assert.equal(r.status, 201);
    }
    assert.equal(f.db.prepare("SELECT COUNT(*) n FROM leads").get().n, 3);
  } finally {
    await f.close();
  }
});

test("contact policies catch obfuscation and public captions, without confusing normal sentences", () => {
  for (const value of [
    "a [at] example [dot] com",
    "(212) 555-0100",
    "@hello_user",
    "Telegram: hello_user",
    "Instagram: hello_user",
    "2\u200b1\u200b2\u200b5\u200b5\u200b5\u200b0\u200b1\u200b0\u200b0",
  ])
    assert(contactFlags(value).length, value);
  assert.equal(contactFlags("I am available this evening.").length, 0);
  assert(
    moderationFlags(
      {
        name: "DEMO",
        title: "Hello",
        bio: "About",
        gallery: [{ caption: "Email a@example.com" }],
      },
      [],
    ).includes("email"),
  );
});

test("untrusted test-payment success cannot credit a wallet", async () => {
  const f = await fixture({
    paymentProvider: {
      async topup({ credits, dollarQuote }) {
        return {
          mode: "LIVE",
          receiptId: "bad",
          credits,
          dollarQuote,
          cashMoved: true,
        };
      },
    },
  });
  try {
    const c = f.client();
    await c.login("provider@demo.test");
    assert.equal(
      (
        await c.call("/api/wallet/topup", {
          method: "POST",
          data: { amount: 50 },
        })
      ).status,
      503,
    );
    assert.equal(
      f.db.prepare("SELECT COUNT(*) n FROM wallet_entries").get().n,
      0,
    );
  } finally {
    await f.close();
  }
});

test("concurrent pending assertions cannot rebind a newly linked identity or its origination", async () => {
  const pending = new Map();
  let bothResolve;
  const both = new Promise((resolve) => (bothResolve = resolve));
  const f = await fixture({
    verifyAssertion: (code) =>
      new Promise((resolve) => {
        pending.set(code, resolve);
        if (pending.size === 2) bothResolve();
      }),
  });
  try {
    const c = f.client();
    await c.call("/api/auth/register", {
      method: "POST",
      data: {
        email: "race@demo.test",
        password: "synthetic-password-123",
        role: "client",
        acceptTerms: true,
        acceptPrivacy: true,
      },
    });
    const challengeA = (await c.call("/api/vai/challenge")).data.challenge,
      challengeB = (await c.call("/api/vai/challenge")).data.challenge;
    const one = c.call("/api/vai/attach", {
        method: "POST",
        data: { code: "pending-one" },
      }),
      two = c.call("/api/vai/attach", {
        method: "POST",
        data: { code: "pending-two" },
      });
    await both;
    const assertion = (challenge, platformVai, originatingPlatform) => ({
      mode: "DEMO",
      siteId: "avictria",
      challenge,
      platformVai,
      level: "PRO",
      activeUntil: new Date(f.time() + DAY).toISOString(),
      originatingPlatform,
      maskedPriorVais: [],
    });
    pending.get("pending-one")(assertion(challengeA, "NEW12345", true));
    assert.equal((await one).status, 200);
    pending.get("pending-two")(assertion(challengeB, "ALT12345", false));
    assert.equal((await two).status, 409);
    const row = f.db
      .prepare("SELECT platform_vai,originating FROM accounts WHERE email=?")
      .get("race@demo.test");
    assert.equal(row.platform_vai, "NEW12345");
    assert.equal(row.originating, 1);
    assert.equal(
      f.db
        .prepare("SELECT consumed_at FROM vai_challenges WHERE id=?")
        .get(challengeB).consumed_at,
      null,
    );
  } finally {
    await f.close();
  }
});

test("actual separate-origin DEMO broker handshake uses 64-hex challenge, redeems once and stores no root", async () => {
  const secret = "synthetic-local-test-secret-at-least-32-characters";
  const broker = createDemoBroker({ port: 0, secret });
  await broker.listen();
  const brokerOrigin = `http://127.0.0.1:${broker.server.address().port}`;
  const f = await fixture({
    verifyAssertion: undefined,
    brokerOrigin,
    brokerSecret: secret,
    now: () => Date.now(),
  });
  try {
    const c = f.client(),
      root = "BRK0001";
    let r = await c.call("/api/auth/register", {
      method: "POST",
      data: {
        email: "broker@demo.test",
        password: "synthetic-password-123",
        role: "provider",
        acceptTerms: true,
        acceptPrivacy: true,
      },
    });
    assert.equal(r.status, 201);
    const { challenge } = (await c.call("/api/vai/challenge")).data;
    assert.match(challenge, /^[a-f0-9]{64}$/);
    const box = await fetch(
      brokerOrigin +
        "/box?" +
        new URLSearchParams({
          siteId: "avictria",
          challenge,
          parentOrigin: ORIGIN,
          level: "PRO",
        }),
    );
    assert.equal(box.status, 200);
    assert((await box.text()).includes("Synthetic 7-character root"));
    const issue = await fetch(brokerOrigin + "/issue", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: brokerOrigin },
      body: JSON.stringify({
        root,
        siteId: "avictria",
        challenge,
        level: "PRO",
        originating: true,
      }),
    });
    assert.equal(issue.status, 200);
    const { code } = await issue.json();
    r = await c.call("/api/vai/attach", { method: "POST", data: { code } });
    assert.equal(r.status, 200);
    assert.equal(r.data.user.activeVai, true);
    assert.match(r.data.user.platformVai, /^[A-Z]{3}-\d{5}$/);
    assert.equal(
      (await c.call("/api/vai/attach", { method: "POST", data: { code } }))
        .status,
      401,
    );
    const account = f.db
      .prepare("SELECT * FROM accounts WHERE email=?")
      .get("broker@demo.test");
    assert.match(account.platform_vai, /^[A-Z]{3}\d{5}$/);
    assert.equal(account.originating, 1);
    const tables = f.db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((x) => x.name);
    assert(
      !tables
        .map((t) => JSON.stringify(f.db.prepare(`SELECT * FROM ${t}`).all()))
        .join("")
        .includes(root),
    );
    assert.equal(broker.issuer.pendingCount(), 0);
  } finally {
    await f.close();
    await broker.close();
  }
});

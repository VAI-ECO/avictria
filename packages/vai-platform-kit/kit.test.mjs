import test from "node:test";
import assert from "node:assert/strict";
import {
  createDemoIssuer,
  createDemoBroker,
} from "./chainpass/demo-broker.mjs";
import { redeemDemoCode } from "./chainpass/demo-client.mjs";
import {
  parseDemoAssertion,
  hasActiveVai,
  parsePlatformVai,
} from "./chainpass/identity.mjs";
import {
  DemoTruRevuSource,
  parseDemoReview,
  LiveTruRevuSource,
  vairifyBookingUrl,
} from "./vairify-addons/trurevu.mjs";
import { createGoConsumer } from "../../examples/go-consumer/server.mjs";

const secret = "synthetic-test-issuer-secret-keep-local-only";
const entry = {
  root: "DEMO123",
  siteId: "avictria",
  challenge: "a".repeat(64),
  level: "PRO",
  originating: true,
};

test("one-time demo codes are opaque, expire and do not disclose or persist the root in claims", () => {
  let now = Date.now();
  const issuer = createDemoIssuer({
    secret,
    now: () => now,
    codeLifetimeMs: 100,
  });
  const code = issuer.issue(entry);
  assert.match(code, /^[a-f0-9]{64}$/);
  assert.ok(!code.includes(entry.root));
  const assertion = issuer.redeem(code);
  assert.ok(!JSON.stringify(assertion).includes(entry.root));
  assert.deepEqual(
    Object.keys(assertion).sort(),
    [
      "mode",
      "siteId",
      "challenge",
      "platformVai",
      "level",
      "activeUntil",
      "originatingPlatform",
      "maskedPriorVais",
    ].sort(),
  );
  assert.equal(issuer.pendingCount(), 0);
  assert.throws(() => issuer.redeem(code));
  const expired = issuer.issue(entry);
  now += 101;
  assert.throws(() => issuer.redeem(expired));
});

test("same root receives separate platform numbers, and GO cannot satisfy PRO", () => {
  const issuer = createDemoIssuer({ secret });
  const pro = issuer.redeem(issuer.issue(entry));
  const go = issuer.redeem(
    issuer.issue({ ...entry, siteId: "blank-go-consumer", level: "GO" }),
  );
  assert.notEqual(pro.platformVai, go.platformVai);
  assert.ok(hasActiveVai(pro, "PRO"));
  assert.ok(hasActiveVai(go, "GO"));
  assert.equal(hasActiveVai(go, "PRO"), false);
  assert.equal(hasActiveVai({ ...pro, status: "lapsed" }, "GO"), false);
  assert.equal(
    hasActiveVai({ ...pro, activeUntil: new Date(0).toISOString() }, "GO"),
    false,
  );
});

test("closed assertion refuses root additions, malformed masks and non-platform identifiers", () => {
  const issuer = createDemoIssuer({ secret }),
    claim = issuer.redeem(issuer.issue(entry));
  assert.throws(() => parseDemoAssertion({ ...claim, root: entry.root }));
  assert.throws(() =>
    parseDemoAssertion({ ...claim, maskedPriorVais: ["ABC-12345"] }),
  );
  assert.equal(parsePlatformVai(entry.root), null);
  assert.throws(() =>
    parseDemoAssertion({ ...claim, platformVai: entry.root }),
  );
});

test("DEMO broker requires server secret, refuses other parent origins and redeems once", async () => {
  const broker = createDemoBroker({ secret, port: 0 });
  await broker.listen();
  const origin = `http://127.0.0.1:${broker.server.address().port}`;
  try {
    const badFrame = await fetch(
      `${origin}/box?siteId=avictria&challenge=${entry.challenge}&parentOrigin=https://example.com`,
    );
    assert.equal(badFrame.status, 400);
    const issued = await fetch(origin + "/issue", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(entry),
    });
    const { code } = await issued.json();
    await assert.rejects(
      redeemDemoCode(code, {
        brokerOrigin: origin,
        secret: "wrong-secret-must-be-at-least-32-characters",
      }),
    );
    const claim = await redeemDemoCode(code, { brokerOrigin: origin, secret });
    assert.equal(claim.mode, "DEMO");
    await assert.rejects(
      redeemDemoCode(code, { brokerOrigin: origin, secret }),
    );
    const otherOrigin = await fetch(origin + "/issue", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://example.com",
      },
      body: JSON.stringify(entry),
    });
    assert.equal(otherOrigin.status, 403);
  } finally {
    await broker.close();
  }
});

test("current synthetic TruRevu has exactly four criteria and 400 Unicode codepoints", async () => {
  const review = {
    mode: "DEMO",
    id: "fixture-1",
    reviewerVai: "DEM-12345",
    subjectType: "provider",
    qualifyingEncounter: true,
    criteria: { punctuality: 4, attitude: 5, communication: 4, experience: 5 },
    comment: "🙂".repeat(400),
  };
  assert.equal(parseDemoReview(review).overall, 4.5);
  assert.throws(() =>
    parseDemoReview({ ...review, comment: "🙂".repeat(401) }),
  );
  assert.throws(() =>
    parseDemoReview({
      ...review,
      criteria: { ...review.criteria, hygiene: 5 },
    }),
  );
  const source = new DemoTruRevuSource({ subject: [review] });
  const result = await source.getHistory("subject");
  assert.equal(result.summary.overall, 4.5);
  assert.equal(result.summary.mode, "DEMO");
  assert.equal(typeof source.writeReview, "undefined");
  await assert.rejects(
    new LiveTruRevuSource().getHistory("subject"),
    /BLOCKED/,
  );
});

test("booking add-on only links to the approved HTTPS host", () => {
  assert.equal(vairifyBookingUrl("javascript:alert(1)"), null);
  assert.equal(vairifyBookingUrl("https://vairify.io.attacker.test/"), null);
  assert.equal(
    vairifyBookingUrl("https://app.vairify.io/profile/demo"),
    "https://app.vairify.io/profile/demo",
  );
});

test("GO consumer persists only its own synthetic platform credential and consumes its challenge", async () => {
  const issuer = createDemoIssuer({ secret });
  const app = createGoConsumer({
    port: 0,
    dbPath: ":memory:",
    verifyAssertion: (code) => issuer.redeem(code),
  });
  await app.listen();
  const origin = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const challengeResponse = await fetch(origin + "/api/go/challenge");
    const cookie = challengeResponse.headers.get("set-cookie").split(";")[0],
      config = await challengeResponse.json();
    const code = issuer.issue({
      ...entry,
      siteId: config.siteId,
      challenge: config.challenge,
      level: "GO",
    });
    const attach = await fetch(origin + "/api/go/attach", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
    assert.equal(attach.status, 200);
    const refresh = await fetch(origin + "/api/go/session", {
        headers: { cookie },
      }),
      state = await refresh.json();
    assert.equal(state.identity.level, "GO");
    assert.match(state.identity.platformVai, /^[A-Z]{3}\d{5}$/);
    assert.deepEqual(state.modules, {
      chat: false,
      trurevu: false,
      booking: false,
    });
    const row = app.db.prepare("SELECT * FROM go_sessions").get();
    assert.equal(row.challenge, null);
    assert.ok(!JSON.stringify(row).includes(entry.root));
    const forged = await fetch(origin + "/api/go/attach", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ root: entry.root }),
    });
    assert.equal(forged.status, 400);
    const replay = await fetch(origin + "/api/go/attach", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
    assert.equal(replay.status, 409);
  } finally {
    await app.close();
  }
});

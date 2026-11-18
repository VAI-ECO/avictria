import { createServer } from "node:http";
import {
  createHash,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { openDatabase, hashPassword } from "./db.mjs";
import { DemoPaymentProvider } from "./payment-provider.mjs";
import { SqliteDemoTruRevuSource } from "./trurevu-source.mjs";
import {
  activeMembership,
  publicUser,
  contactFlags,
  moderationFlags,
  formatVai,
} from "../shared/sites/policy.mjs";

const DAY = 86400000,
  stamp = (t) => new Date(t).toISOString(),
  hash = (s) => createHash("sha256").update(s).digest("hex");
const parse = (s) => JSON.parse(s || "null"),
  bool = (v) => v === "true" || v === "1",
  slug = (s) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code, message) => {
  throw new ApiError(status, code, message);
};
function exact(data, keys) {
  if (!data || typeof data !== "object" || Array.isArray(data))
    fail(400, "INVALID_BODY", "Expected a JSON object.");
  for (const key of Object.keys(data))
    if (!keys.includes(key))
      fail(
        400,
        "UNEXPECTED_FIELD",
        "This request contains an unsupported field.",
      );
}
function text(value, max = 1000, min = 1) {
  if (
    typeof value !== "string" ||
    [...value.trim()].length < min ||
    [...value].length > max
  )
    fail(400, "INVALID_TEXT", `Enter between ${min} and ${max} characters.`);
  return value.trim();
}
function email(value) {
  const v = text(value, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
    fail(400, "INVALID_EMAIL", "Enter a valid email address.");
  return v;
}
function number(value, min, max, integer = false) {
  const n = Number(value);
  if (
    value === "" ||
    value === null ||
    !Number.isFinite(n) ||
    n < min ||
    n > max ||
    (integer && !Number.isInteger(n))
  )
    fail(400, "INVALID_NUMBER", `Enter a number from ${min} to ${max}.`);
  return n;
}
function json(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers,
  });
  res.end(JSON.stringify(body));
}
async function body(req) {
  let size = 0,
    raw = "";
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1800000) fail(413, "BODY_TOO_LARGE", "Request too large.");
    raw += chunk;
  }
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    fail(400, "INVALID_JSON", "Invalid JSON request.");
  }
}
const cookies = (req) =>
  Object.fromEntries(
    String(req.headers.cookie || "")
      .split(";")
      .map((v) => v.trim().split("="))
      .filter((v) => v.length === 2),
  );

export function createApp({
  dbPath = "data/avictria-demo.sqlite",
  verifyAssertion,
  now = () => Date.now(),
  appOrigin = process.env.APP_ORIGIN || "http://127.0.0.1:5173",
  brokerOrigin = process.env.BROKER_ORIGIN || "http://127.0.0.1:4174",
  brokerSecret = process.env.DEMO_BROKER_SECRET,
  paymentProvider = new DemoPaymentProvider(),
} = {}) {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.AVICTRIA_ALLOW_DEMO !== "1"
  )
    throw new Error(
      "DEMO backend refuses production mode. Live integrations are not implemented.",
    );
  const db = openDatabase(dbPath, now()),
    limits = new Map();
  const run = (sql, ...args) => db.prepare(sql).run(...args),
    get = (sql, ...args) => db.prepare(sql).get(...args),
    all = (sql, ...args) => db.prepare(sql).all(...args);
  const config = () =>
    Object.fromEntries(
      all("SELECT * FROM config").map((r) => [r.key, parse(r.value)]),
    );
  const cities = () =>
    all("SELECT * FROM cities ORDER BY name").map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      country: r.country,
      countrySlug: r.country_slug,
      state: r.state,
      stateSlug: r.state_slug,
    }));
  const categories = () => all("SELECT * FROM categories ORDER BY name");
  const pages = (admin) =>
    all(
      `SELECT * FROM cms ${admin ? "" : "WHERE published=1 OR kind='legal'"} ORDER BY title`,
    ).map((p) => ({
      ...p,
      type: p.kind,
      published: !!p.published,
      copyPending: !p.published,
    }));
  const faqs = [
    {
      question: "What does the V.A.I. badge mean?",
      answer:
        "In this DEMO it represents a simulated active PRO credential. No real identity check has occurred. Live badges must come from ChainPass and are not a guarantee about conduct.",
    },
    {
      question: "How do I contact a provider?",
      answer:
        "Browse freely. An active PRO V.A.I. is required for Chat. All people and conversations in this local DEMO are synthetic.",
    },
    {
      question: "Can I write a review here?",
      answer:
        "Avictria consumes TruRevu and has no review form. Displayed DEMO reviews are synthetic fixtures; the live encounter connection is blocked.",
    },
    {
      question: "Can I buy advertising?",
      answer:
        "You can test a DEMO wallet and city placement. Credits have no cash value. Prices and a real payment processor are not approved.",
    },
  ];
  const userFor = (req) => {
    const token = cookies(req).avictria_session;
    if (!token) return null;
    return (
      get(
        "SELECT a.*,s.token_hash AS session_hash FROM accounts a JOIN sessions s ON s.user_id=a.id WHERE s.token_hash=? AND s.expires_at>?",
        hash(token),
        now(),
      ) || null
    );
  };
  const requireUser = (req, role, active = false) => {
    const user = userFor(req);
    if (!user) fail(401, "SIGN_IN_REQUIRED", "Sign in to continue.");
    if (role && user.role !== role)
      fail(403, "ROLE_REQUIRED", `This action requires a ${role} account.`);
    if (active && !activeMembership(user, now()))
      fail(403, "ACTIVE_VAI_REQUIRED", "An active PRO V.A.I. is required.");
    return user;
  };
  const authCookie = (res, id) => {
    const token = randomBytes(32).toString("hex");
    run("INSERT INTO sessions VALUES(?,?,?)", hash(token), id, now() + 7 * DAY);
    res.setHeader(
      "Set-Cookie",
      `avictria_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${appOrigin.startsWith("https:") ? "; Secure" : ""}`,
    );
  };
  function rate(req, key, max = 30) {
    const k = `${req.socket.remoteAddress}:${key}`,
      item = limits.get(k);
    if (!item || item.until < now()) {
      limits.set(k, { n: 1, until: now() + 60000 });
      return;
    }
    if (++item.n > max)
      fail(429, "RATE_LIMIT", "Please wait a minute before trying again.");
  }
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      db.exec("COMMIT");
      return value;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  const trurevuSource = new SqliteDemoTruRevuSource(db);
  const reviewsFor = (userId) => trurevuSource.getHistorySync(userId).reviews;
  function reviewSummary(userId) {
    const rows = reviewsFor(userId);
    return {
      score: rows.length
        ? rows.reduce((s, r) => s + r.score, 0) / rows.length
        : null,
      reviewCount: rows.length,
    };
  }
  const cityBy = (id) => get("SELECT * FROM cities WHERE id=?", id);
  function placementFor(userId, cityId) {
    const p = get(
      "SELECT * FROM placements WHERE user_id=? AND expires_at>?",
      userId,
      stamp(now()),
    );
    if (!p) return null;
    return all(
      "SELECT * FROM placement_terms WHERE placement_id=? AND starts_at<=? AND ends_at>?",
      p.id,
      stamp(now()),
      stamp(now()),
    ).some((t) => parse(t.city_ids).includes(cityId))
      ? p
      : null;
  }
  function profileShape(p, viewer, cityId) {
    const a = get("SELECT * FROM accounts WHERE id=?", p.user_id),
      city = cityBy(p.city_id),
      active = activeMembership(a, now()),
      canView = activeMembership(viewer, now()) || !!p.show_reviews_visitors,
      summary = reviewSummary(a.id),
      reviews = canView ? reviewsFor(a.id) : [];
    const palette = [
      ["#dddcd7", "#b1b2b0"],
      ["#d9dfdf", "#9fb0ae"],
      ["#e7d9d1", "#bea99b"],
      ["#dfe0e8", "#aaaac2"],
    ];
    return {
      id: p.id,
      userId: a.id,
      slug: p.slug,
      name: p.name,
      title: p.title,
      cityId: p.city_id,
      city: city.name,
      country: city.country,
      state: city.state,
      gender: p.gender,
      categories: parse(p.categories),
      catersTo: parse(p.caters_to),
      ethnicity: p.ethnicity,
      rate: p.hide_rates && !activeMembership(viewer, now()) ? null : p.rate,
      available: !!p.available,
      touring: parse(p.touring),
      activeVai: active,
      activeUntil: a.active_until,
      level: a.level,
      platformVai: formatVai(a.platform_vai),
      score: canView ? summary.score : null,
      reviewCount: canView ? summary.reviewCount : 0,
      reviewsHidden: !canView,
      sponsored: active && !!placementFor(a.id, cityId || p.city_id),
      bookingLinked: !!p.booking_link,
      bookingUrl: p.booking_link,
      bio: p.bio,
      colors: palette[Number(p.id.replace(/\D/g, "")) % 4] || palette[0],
      avatar: p.name.replace("DEMO ", "").slice(0, 2).toUpperCase(),
      attributes: parse(p.attributes),
      gallery: parse(p.gallery),
      incall: !!p.incall,
      outcall: !!p.outcall,
      hideRates: !!p.hide_rates,
      showReviewsToVisitors: !!p.show_reviews_visitors,
      requireHistory: !!p.require_history,
      minClientScore: p.min_client_score,
      externalReviews: parse(p.external_reviews),
      reviews,
      status: p.status,
      updatedAt: p.updated_at,
      mode: "DEMO",
    };
  }
  function search(params, viewer) {
    const cfg = config(),
      city = params.get("city") || "",
      tourDate =
        params.get("tourDate") ||
        params.get("touringDate") ||
        new Date(now()).toISOString().slice(0, 10);
    const verified = params.has("verified")
      ? bool(params.get("verified"))
      : cfg.verifiedDefault;
    let list = all("SELECT * FROM profiles WHERE status='approved'").map((p) =>
      profileShape(p, viewer, city),
    );
    list = list.filter((p) => {
      const touring = p.touring.some(
        (t) =>
          (!city || t.cityId === city) &&
          t.from <= tourDate &&
          t.to >= tourDate,
      );
      return (
        p.activeVai &&
        (!verified || p.activeVai) &&
        (!city || p.cityId === city || touring || p.sponsored) &&
        (!params.get("country") ||
          (cityBy(city)?.country || p.country).toLowerCase() ===
            params.get("country").replaceAll("-", " ").toLowerCase()) &&
        (!params.get("state") ||
          (cityBy(city)?.state || p.state).toLowerCase() ===
            params.get("state").replaceAll("-", " ").toLowerCase()) &&
        (!params.get("gender") ||
          params.get("gender") === "All" ||
          p.gender === params.get("gender")) &&
        (!params.get("minRate") ||
          (p.rate !== null && p.rate >= Number(params.get("minRate")))) &&
        (!params.get("maxRate") ||
          (p.rate !== null && p.rate <= Number(params.get("maxRate")))) &&
        (!params.get("catersTo") ||
          p.catersTo.includes("All") ||
          p.catersTo.includes(params.get("catersTo"))) &&
        (!params.get("category") ||
          p.categories.includes(params.get("category"))) &&
        (!bool(params.get("hasReviews")) || p.reviewCount > 0) &&
        (!params.get("minScore") ||
          (p.score !== null && p.score >= Number(params.get("minScore")))) &&
        (!bool(params.get("available")) || p.available) &&
        ((!bool(params.get("touring")) && !params.has("touringDate")) ||
          touring) &&
        (!bool(params.get("booking")) || p.bookingLinked) &&
        (!params.get("ethnicity") ||
          p.ethnicity
            .toLowerCase()
            .includes(params.get("ethnicity").toLowerCase()))
      );
    });
    list.sort(
      (a, b) =>
        Number(b.sponsored) - Number(a.sponsored) ||
        Number(b.available) - Number(a.available) ||
        Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    );
    const total = list.length,
      pageSize = Number(params.get("pageSize") || 6);
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 30)
      fail(400, "INVALID_PAGE", "Page size must be between 1 and 30.");
    const pages = Math.max(1, Math.ceil(total / pageSize)),
      page = Number(params.get("page") || 1);
    if (!Number.isInteger(page) || page < 1)
      fail(400, "INVALID_PAGE", "Invalid page.");
    return {
      profiles: list.slice((page - 1) * pageSize, page * pageSize),
      total,
      page,
      pageSize,
      pages,
      mode: "DEMO",
    };
  }
  function threadFor(id, user) {
    const t = get("SELECT * FROM threads WHERE id=?", id);
    if (!t || ![t.member_a, t.member_b].includes(user.id))
      fail(404, "THREAD_UNAVAILABLE", "Conversation unavailable.");
    return t;
  }
  const otherId = (t, user) =>
    t.member_a === user.id ? t.member_b : t.member_a;
  function otherShape(id, viewer) {
    const u = get("SELECT * FROM accounts WHERE id=?", id),
      p = get("SELECT * FROM profiles WHERE user_id=?", id);
    return {
      id: u.id,
      platformVai: formatVai(u.platform_vai),
      activeVai: activeMembership(u, now()),
      ...(activeMembership(viewer, now())
        ? reviewSummary(u.id)
        : { score: null, reviewCount: 0 }),
      externalReviews: !!(p && parse(p.external_reviews).length),
      mode: "DEMO",
    };
  }
  function threadShape(t, u) {
    const read = Number(
        get(
          "SELECT last_read FROM thread_reads WHERE user_id=? AND thread_id=?",
          u.id,
          t.id,
        )?.last_read || 0,
      ),
      unread = get(
        "SELECT count(*) AS n FROM messages WHERE thread_id=? AND sender_id<>? AND rowid>?",
        t.id,
        u.id,
        read,
      ).n,
      last = get(
        "SELECT * FROM messages WHERE thread_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1",
        t.id,
      );
    return {
      id: t.id,
      other: otherShape(otherId(t, u), u),
      blocked: !!get(
        "SELECT 1 FROM blocks WHERE owner_id=? AND target_id=?",
        u.id,
        otherId(t, u),
      ),
      lastMessage: last ? last.text || "Location snapshot" : null,
      unread,
      createdAt: t.created_at,
    };
  }
  function sendAllowed(t, u) {
    if (!activeMembership(u, now()))
      fail(403, "ACTIVE_VAI_REQUIRED", "An active PRO V.A.I. is required.");
    const other = get("SELECT * FROM accounts WHERE id=?", otherId(t, u));
    if (
      !activeMembership(other, now()) ||
      get(
        "SELECT 1 FROM blocks WHERE (owner_id=? AND target_id=?) OR (owner_id=? AND target_id=?)",
        u.id,
        other.id,
        other.id,
        u.id,
      )
    )
      fail(
        403,
        "CONVERSATION_UNAVAILABLE",
        "This conversation is unavailable.",
      );
    const p = get("SELECT * FROM profiles WHERE user_id=?", other.id);
    if (u.role === "client" && p?.require_history) {
      const s = reviewSummary(u.id);
      if (!s.reviewCount || s.score < p.min_client_score)
        fail(
          403,
          "HISTORY_REQUIRED",
          "This provider requires qualifying TruRevu history before Chat.",
        );
    }
  }
  function wallet(id) {
    return {
      balance: get(
        "SELECT coalesce(sum(delta),0) AS balance FROM wallet_entries WHERE user_id=?",
        id,
      ).balance,
      entries: all(
        "SELECT * FROM wallet_entries WHERE user_id=? ORDER BY created_at DESC,rowid DESC",
        id,
      ).map((e) => ({
        id: e.id,
        delta: e.delta,
        kind: e.kind,
        createdAt: e.created_at,
        mode: "DEMO",
      })),
    };
  }
  function placementShape(p) {
    const terms = all(
        "SELECT * FROM placement_terms WHERE placement_id=? ORDER BY starts_at",
        p.id,
      ).map((t) => ({
        id: t.id,
        startsAt: t.starts_at,
        endsAt: t.ends_at,
        cityIds: parse(t.city_ids),
      })),
      current = terms.find(
        (t) => Date.parse(t.startsAt) <= now() && Date.parse(t.endsAt) > now(),
      ),
      next = terms.find((t) => Date.parse(t.startsAt) > now()),
      cityIds = current?.cityIds || [];
    return {
      id: p.id,
      cityIds,
      nextCityIds: next?.cityIds || null,
      cities: cityIds.map((id) => cityBy(id)?.name),
      terms,
      expiresAt: p.expires_at,
      active: !!current,
      mode: "DEMO",
    };
  }
  function processReminders() {
    const cfg = config(),
      items = all(
        "SELECT * FROM placements WHERE expires_at>? AND expires_at<=?",
        stamp(now()),
        stamp(now() + cfg.reminderDays * DAY),
      );
    let n = 0;
    for (const p of items) {
      const r = run(
        "INSERT OR IGNORE INTO reminders VALUES(?,?,?,?)",
        randomUUID(),
        p.id,
        p.expires_at,
        stamp(now()),
      );
      n += Number(r.changes);
    }
    return n;
  }
  function validateProfile(data, user) {
    const keys = [
      "name",
      "title",
      "cityId",
      "gender",
      "categories",
      "rate",
      "catersTo",
      "ethnicity",
      "bio",
      "available",
      "touring",
      "bookingLinked",
      "hideRates",
      "showReviewsToVisitors",
      "requireHistory",
      "minClientScore",
      "attributes",
      "gallery",
      "externalReviews",
      "incall",
      "outcall",
    ];
    exact(data, keys);
    const existing = get("SELECT * FROM profiles WHERE user_id=?", user.id);
    const base = existing ? profileShape(existing, user) : {};
    const d = { ...base, ...data };
    d.name = text(d.name, 60);
    d.title = text(d.title, 120);
    d.bio = text(d.bio, 3000);
    if (!cityBy(d.cityId)) fail(400, "INVALID_CITY", "Choose a known city.");
    if (!["Female", "Male", "Trans", "Non-binary"].includes(d.gender))
      fail(400, "INVALID_GENDER", "Choose a supported gender.");
    d.rate = number(d.rate, 0, 100000);
    if (
      !Array.isArray(d.categories) ||
      d.categories.length > 10 ||
      d.categories.some((c) => !get("SELECT 1 FROM categories WHERE id=?", c))
    )
      fail(400, "INVALID_CATEGORY", "Choose supported categories.");
    d.catersTo = Array.isArray(d.catersTo) ? d.catersTo : ["All"];
    if (
      d.catersTo.length > 10 ||
      d.catersTo.some(
        (c) => !["All", "Men", "Women", "Couples", "Non-binary"].includes(c),
      )
    )
      fail(400, "INVALID_CATERS", "Choose supported audiences.");
    d.ethnicity =
      typeof d.ethnicity === "string" ? text(d.ethnicity, 80, 0) : "";
    d.touring = d.touring || [];
    if (!Array.isArray(d.touring) || d.touring.length > 20)
      fail(400, "INVALID_TOUR", "Invalid touring dates.");
    for (const t of d.touring) {
      exact(t, ["cityId", "from", "to"]);
      if (
        !cityBy(t.cityId) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(t.from) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(t.to) ||
        t.from > t.to
      )
        fail(400, "INVALID_TOUR", "Choose a known city and valid date range.");
    }
    d.minClientScore = number(d.minClientScore || 0, 0, 5);
    d.attributes = d.attributes || {};
    exact(d.attributes, ["age", "height", "languages"]);
    if (d.attributes.age !== undefined)
      d.attributes.age = number(d.attributes.age, 18, 100, true);
    if (d.attributes.height !== undefined)
      d.attributes.height = text(String(d.attributes.height), 40, 0);
    if (
      d.attributes.languages !== undefined &&
      (!Array.isArray(d.attributes.languages) ||
        d.attributes.languages.length > 10 ||
        d.attributes.languages.some(
          (x) => typeof x !== "string" || x.length > 40,
        ))
    )
      fail(400, "INVALID_ATTRIBUTES", "Invalid language list.");
    d.gallery = d.gallery || [];
    if (!Array.isArray(d.gallery) || d.gallery.length > 3)
      fail(400, "INVALID_GALLERY", "Upload at most three DEMO images.");
    for (const g of d.gallery) {
      exact(g, ["dataUrl", "caption"]);
      if (
        !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(
          g.dataUrl,
        ) ||
        g.dataUrl.length > 500000
      )
        fail(
          400,
          "INVALID_GALLERY",
          "Use PNG, JPEG or WebP images under 375 KB.",
        );
      g.caption = text(g.caption || "DEMO image", 150);
    }
    d.externalReviews = d.externalReviews || [];
    if (!Array.isArray(d.externalReviews) || d.externalReviews.length > 5)
      fail(
        400,
        "INVALID_EXTERNAL_REVIEWS",
        "At most five external references.",
      );
    for (const r of d.externalReviews) {
      exact(r, ["url", "caption"]);
      try {
        const url = new URL(r.url);
        if (
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          /(^|\.)(wa\.me|whatsapp\.com|t\.me|telegram\.me|telegram\.org|instagram\.com|snapchat\.com|signal\.me)$/i.test(
            url.hostname,
          )
        )
          throw 0;
      } catch {
        fail(400, "INVALID_LINK", "External references need an HTTPS URL.");
      }
      r.caption = text(r.caption, 150);
    }
    return {
      name: d.name,
      title: d.title,
      cityId: d.cityId,
      gender: d.gender,
      categories: d.categories,
      rate: d.rate,
      catersTo: d.catersTo,
      ethnicity: d.ethnicity,
      bio: d.bio,
      available: !!d.available,
      touring: d.touring,
      bookingLinked: !!d.bookingLinked,
      hideRates: !!d.hideRates,
      showReviewsToVisitors: !!d.showReviewsToVisitors,
      requireHistory: !!d.requireHistory,
      minClientScore: d.minClientScore,
      attributes: d.attributes,
      gallery: d.gallery,
      externalReviews: d.externalReviews,
      incall: d.incall !== false,
      outcall: d.outcall !== false,
    };
  }
  function approveProfile(row) {
    const d = parse(row.payload),
      old = get("SELECT * FROM profiles WHERE user_id=?", row.user_id),
      id = old?.id || randomUUID(),
      profileSlug = old?.slug || `demo-${slug(d.name)}-${id.slice(0, 6)}`;
    const values = [
      id,
      row.user_id,
      profileSlug,
      d.name,
      d.title,
      d.cityId,
      d.gender,
      d.rate,
      JSON.stringify(d.categories),
      JSON.stringify(d.catersTo),
      d.ethnicity,
      d.bio,
      Number(d.available),
      JSON.stringify(d.touring),
      d.bookingLinked ? "https://vairify.io/" : null,
      Number(d.hideRates),
      Number(d.showReviewsToVisitors),
      Number(d.requireHistory),
      d.minClientScore,
      JSON.stringify(d.attributes),
      JSON.stringify(d.gallery),
      JSON.stringify(d.externalReviews),
      Number(d.incall),
      Number(d.outcall),
      "approved",
      stamp(now()),
    ];
    run(
      `INSERT OR REPLACE INTO profiles VALUES(${values.map(() => "?").join(",")})`,
      ...values,
    );
  }
  async function handler(req, res) {
    try {
      const url = new URL(req.url, "http://127.0.0.1"),
        path = url.pathname,
        method = req.method;
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
        if (req.headers.origin !== appOrigin)
          fail(403, "ORIGIN_REJECTED", "Request origin is not allowed.");
        if (
          req.headers["content-type"] &&
          !req.headers["content-type"].startsWith("application/json")
        )
          fail(415, "JSON_REQUIRED", "Use a JSON request.");
      }
      if (method === "GET" && path === "/api/health")
        return json(res, 200, {
          ok: true,
          mode: "DEMO",
          database: "SQLite local test adapter",
          live: {
            chainpass: "BLOCKED",
            payments: "BLOCKED",
            trurevu: "BLOCKED",
          },
        });
      if (method === "GET" && path === "/api/catalog")
        return json(res, 200, {
          cities: cities(),
          categories: categories(),
          config: config(),
          cms: pages(false),
          faqs,
          mode: "DEMO",
        });
      if (method === "GET" && path === "/api/bootstrap")
        return json(res, 200, {
          mode: "DEMO",
          session: publicUser(userFor(req), now()),
          cities: cities(),
          categories: categories(),
          config: config(),
          cms: pages(false),
          faqs,
        });
      if (method === "GET" && path === "/api/session")
        return json(res, 200, {
          user: publicUser(userFor(req), now()),
          mode: "DEMO",
        });
      if (method === "POST" && path === "/api/auth/register") {
        rate(req, "auth", 20);
        const d = await body(req);
        exact(d, ["email", "password", "role", "acceptTerms", "acceptPrivacy"]);
        const e = email(d.email),
          password = text(d.password, 128, 10);
        if (!e.endsWith(".test"))
          fail(
            400,
            "DEMO_EMAIL_REQUIRED",
            "Use a synthetic .test email in this DEMO.",
          );
        if (
          !["provider", "client"].includes(d.role) ||
          d.acceptTerms !== true ||
          d.acceptPrivacy !== true
        )
          fail(
            400,
            "CONSENT_REQUIRED",
            "Choose provider or client and accept the Terms and Privacy Policy.",
          );
        if (get("SELECT 1 FROM accounts WHERE email=?", e))
          fail(409, "ACCOUNT_EXISTS", "An account already exists.");
        const id = randomUUID();
        run(
          "INSERT INTO accounts(id,email,password_hash,role,created_at) VALUES(?,?,?,?,?)",
          id,
          e,
          hashPassword(password),
          d.role,
          stamp(now()),
        );
        authCookie(res, id);
        return json(res, 201, {
          user: publicUser(get("SELECT * FROM accounts WHERE id=?", id), now()),
          mode: "DEMO",
        });
      }
      if (method === "POST" && path === "/api/auth/login") {
        rate(req, "auth", 20);
        const d = await body(req);
        exact(d, ["email", "password"]);
        const e = email(d.email),
          password = text(d.password, 128, 1),
          u = get("SELECT * FROM accounts WHERE email=?", e);
        const [salt, key] = (
          u?.password_hash ||
          "00000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000"
        ).split(":");
        const actual = scryptSync(password, salt, 32);
        if (!u || !timingSafeEqual(actual, Buffer.from(key, "hex")))
          fail(401, "INVALID_LOGIN", "Email or password is incorrect.");
        authCookie(res, u.id);
        return json(res, 200, { user: publicUser(u, now()), mode: "DEMO" });
      }
      if (method === "POST" && path === "/api/auth/logout") {
        exact(await body(req), []);
        const u = userFor(req);
        if (u) run("DELETE FROM sessions WHERE token_hash=?", u.session_hash);
        res.setHeader(
          "Set-Cookie",
          "avictria_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
        );
        return json(res, 200, { ok: true });
      }
      if (method === "GET" && path === "/api/vai/challenge") {
        const u = requireUser(req);
        const challenge = randomBytes(32).toString("hex");
        run(
          "INSERT INTO vai_challenges VALUES(?,?,?,?,NULL)",
          challenge,
          u.id,
          u.session_hash,
          now() + 5 * 60000,
        );
        return json(res, 200, {
          challenge,
          brokerOrigin,
          siteId: "avictria",
          requiredLevel: "PRO",
          parentOrigin: appOrigin,
          mode: "DEMO",
        });
      }
      if (
        method === "POST" &&
        (path === "/api/vai/attach" || path === "/api/auth/chainpass")
      ) {
        const d = await body(req),
          u = requireUser(req);
        exact(d, path === "/api/vai/attach" ? ["code"] : ["assertionToken"]);
        const code = text(d.code || d.assertionToken, 200);
        let a;
        try {
          if (verifyAssertion)
            a = await verifyAssertion(code, {
              userId: u.id,
              siteId: "avictria",
            });
          else {
            const { redeemDemoCode } = await import(
              "../packages/vai-platform-kit/chainpass/demo-client.mjs"
            );
            a = await redeemDemoCode(code, {
              brokerOrigin,
              secret: brokerSecret,
            });
          }
        } catch {
          fail(
            401,
            "ASSERTION_REJECTED",
            "The DEMO credential could not be redeemed. Start a fresh ChainPass box.",
          );
        }
        exact(a, [
          "mode",
          "siteId",
          "challenge",
          "platformVai",
          "level",
          "activeUntil",
          "originatingPlatform",
          "maskedPriorVais",
        ]);
        const c = get("SELECT * FROM vai_challenges WHERE id=?", a.challenge);
        const canonicalVai = String(a.platformVai || "").replace("-", "");
        if (
          a.mode !== "DEMO" ||
          a.siteId !== "avictria" ||
          a.level !== "PRO" ||
          !c ||
          c.user_id !== u.id ||
          c.session_hash !== u.session_hash ||
          c.expires_at <= now() ||
          c.consumed_at ||
          !/^[A-Z]{3}[0-9]{5}$/.test(canonicalVai) ||
          !Number.isFinite(Date.parse(a.activeUntil)) ||
          Date.parse(a.activeUntil) <= now() ||
          typeof a.originatingPlatform !== "boolean" ||
          !Array.isArray(a.maskedPriorVais) ||
          a.maskedPriorVais.some((v) => !/^XXX-XX[A-Z0-9]{3}$/.test(v))
        )
          fail(
            401,
            "ASSERTION_REJECTED",
            "The DEMO assertion is invalid, expired or belongs to another session.",
          );
        if (
          u.platform_vai &&
          (u.platform_vai !== canonicalVai ||
            !!u.originating !== a.originatingPlatform)
        )
          fail(
            409,
            "VAI_REBIND_BLOCKED",
            "An existing account cannot change its platform identity or originating-platform attribution.",
          );
        if (
          get(
            "SELECT id FROM accounts WHERE platform_vai=? AND id<>?",
            canonicalVai,
            u.id,
          )
        )
          fail(
            409,
            "VAI_ALREADY_ATTACHED",
            "This DEMO platform number is already attached.",
          );
        transaction(() => {
          const current = requireUser(req),
            currentChallenge = get(
              "SELECT * FROM vai_challenges WHERE id=?",
              a.challenge,
            );
          if (
            current.id !== u.id ||
            current.session_hash !== u.session_hash ||
            !currentChallenge ||
            currentChallenge.consumed_at ||
            currentChallenge.expires_at <= now()
          )
            fail(
              401,
              "ASSERTION_REJECTED",
              "The pending assertion session expired or was consumed.",
            );
          if (
            current.platform_vai &&
            (current.platform_vai !== canonicalVai ||
              !!current.originating !== a.originatingPlatform)
          )
            fail(
              409,
              "VAI_REBIND_BLOCKED",
              "An existing account cannot change identity or originating attribution.",
            );
          run(
            "UPDATE vai_challenges SET consumed_at=? WHERE id=?",
            now(),
            c.id,
          );
          run(
            "UPDATE accounts SET platform_vai=?,level=?,active_until=?,originating=?,masked_prior=? WHERE id=?",
            canonicalVai,
            a.level,
            a.activeUntil,
            Number(a.originatingPlatform),
            JSON.stringify(a.maskedPriorVais),
            u.id,
          );
        });
        return json(res, 200, {
          user: publicUser(
            get("SELECT * FROM accounts WHERE id=?", u.id),
            now(),
          ),
          mode: "DEMO",
        });
      }
      if (method === "GET" && path === "/api/search")
        return json(res, 200, search(url.searchParams, userFor(req)));
      const profileMatch = /^\/api\/profiles?\/([^/]+)$/.exec(path);
      if (method === "GET" && profileMatch) {
        const p = get(
          "SELECT * FROM profiles WHERE slug=? AND status='approved'",
          decodeURIComponent(profileMatch[1]),
        );
        if (
          !p ||
          !activeMembership(
            get("SELECT * FROM accounts WHERE id=?", p.user_id),
            now(),
          )
        )
          fail(404, "PROFILE_NOT_FOUND", "Profile not found.");
        const viewer = userFor(req);
        return json(res, 200, {
          profile: profileShape(p, viewer),
          related: all(
            "SELECT * FROM profiles WHERE city_id=? AND id<>? AND status='approved'",
            p.city_id,
            p.id,
          )
            .filter((x) =>
              activeMembership(
                get("SELECT * FROM accounts WHERE id=?", x.user_id),
                now(),
              ),
            )
            .slice(0, 3)
            .map((x) => profileShape(x, viewer)),
        });
      }
      if (
        method === "POST" &&
        (path === "/api/profile" || path === "/api/profiles")
      ) {
        const payload = await body(req),
          u = requireUser(req, "provider", true),
          d = validateProfile(payload, u),
          flags = moderationFlags(d, config().moderationWords),
          id = randomUUID();
        run(
          "INSERT INTO moderation(id,user_id,payload,status,flags,created_at) VALUES(?,?,?,?,?,?)",
          id,
          u.id,
          JSON.stringify(d),
          "pending",
          JSON.stringify(flags),
          stamp(now()),
        );
        return json(res, 202, {
          moderationId: id,
          status: "pending",
          flags,
          mode: "DEMO",
        });
      }
      if (method === "GET" && path === "/api/dashboard") {
        const u = requireUser(req);
        processReminders();
        const p = get("SELECT * FROM profiles WHERE user_id=?", u.id);
        return json(res, 200, {
          user: publicUser(u, now()),
          wallet: wallet(u.id),
          config: config(),
          placements: all("SELECT * FROM placements WHERE user_id=?", u.id).map(
            placementShape,
          ),
          metrics: all(
            "SELECT m.city_id AS cityId,c.name AS city,m.day,sum(CASE WHEN kind='impression' THEN 1 ELSE 0 END) AS impressions,sum(CASE WHEN kind='click' THEN 1 ELSE 0 END) AS clicks FROM metrics m JOIN placements p ON p.id=m.placement_id JOIN cities c ON c.id=m.city_id WHERE p.user_id=? GROUP BY m.city_id,m.day ORDER BY m.day DESC",
            u.id,
          ),
          myProfile: p ? profileShape(p, u) : null,
          moderation: all(
            "SELECT * FROM moderation WHERE user_id=? ORDER BY created_at DESC",
            u.id,
          ).map((r) => ({
            ...r,
            payload: parse(r.payload),
            flags: parse(r.flags),
          })),
          reminders: all(
            "SELECT r.* FROM reminders r JOIN placements p ON p.id=r.placement_id WHERE p.user_id=? ORDER BY r.created_at DESC",
            u.id,
          ),
          mode: "DEMO",
        });
      }
      if (method === "POST" && path === "/api/wallet/topup") {
        const d = await body(req),
          u = requireUser(req, "provider", true);
        exact(d, ["amount", "credits"]);
        const cfg = config(),
          amount = number(
            d.amount ?? d.credits,
            cfg.topupMin,
            cfg.topupMax,
            true,
          );
        let receipt;
        try {
          receipt = await paymentProvider.topup({
            credits: amount,
            userId: u.id,
            dollarQuote: Number((amount / cfg.creditsPerDollar).toFixed(2)),
          });
        } catch {
          fail(
            503,
            "PAYMENT_BLOCKED",
            "The test payment provider could not credit this wallet.",
          );
        }
        if (
          receipt?.mode !== "DEMO" ||
          receipt.cashMoved !== false ||
          receipt.credits !== amount ||
          receipt.dollarQuote !==
            Number((amount / cfg.creditsPerDollar).toFixed(2)) ||
          typeof receipt.receiptId !== "string"
        )
          fail(
            503,
            "PAYMENT_REJECTED",
            "Only a DEMO test payment receipt is accepted.",
          );
        transaction(() => {
          requireUser(req, "provider", true);
          run(
            "INSERT INTO wallet_entries VALUES(?,?,?,?,?,?)",
            randomUUID(),
            u.id,
            amount,
            "demo_test_topup",
            receipt.receiptId,
            stamp(now()),
          );
          run(
            "INSERT INTO payment_receipts VALUES(?,?,?,?,?,?,?)",
            receipt.receiptId,
            u.id,
            amount,
            receipt.dollarQuote,
            cfg.creditsPerDollar,
            "DEMO",
            stamp(now()),
          );
        });
        return json(res, 201, {
          wallet: wallet(u.id),
          receipt,
          processor: "DEMO test payment provider; no money moved",
          mode: "DEMO",
        });
      }
      const renewal = /^\/api\/placements\/([^/]+)\/renew$/.exec(path);
      if (method === "POST" && (path === "/api/placements" || renewal)) {
        const d = await body(req),
          u = requireUser(req, "provider", true);
        exact(d, ["cityIds"]);
        const cfg = config(),
          p = get("SELECT * FROM placements WHERE user_id=?", u.id);
        if (
          !Array.isArray(d.cityIds) ||
          !d.cityIds.length ||
          d.cityIds.length > 20 ||
          new Set(d.cityIds).size !== d.cityIds.length ||
          d.cityIds.some((id) => !cityBy(id))
        )
          fail(400, "INVALID_CITIES", "Choose one or more different cities.");
        if (
          !get(
            "SELECT 1 FROM profiles WHERE user_id=? AND status='approved'",
            u.id,
          )
        )
          fail(
            403,
            "PROFILE_REQUIRED",
            "An approved provider profile is required.",
          );
        if (renewal && (!p || p.id !== renewal[1]))
          fail(404, "PLACEMENT_NOT_FOUND", "Placement not found.");
        if (!renewal && p && Date.parse(p.expires_at) > now())
          fail(409, "RENEW_REQUIRED", "Renew the existing placement.");
        const cost = cfg.cityCost * d.cityIds.length;
        if (!Number.isSafeInteger(cost) || cost < 0)
          fail(
            409,
            "CONFIG_INVALID",
            "DEMO placement configuration needs review.",
          );
        const result = transaction(() => {
          requireUser(req, "provider", true);
          if (wallet(u.id).balance < cost)
            fail(409, "INSUFFICIENT_CREDITS", "Add enough DEMO credits first.");
          const id = p?.id || randomUUID(),
            startsAt = stamp(
              Math.max(now(), renewal ? Date.parse(p.expires_at) : now()),
            ),
            expiry = stamp(Date.parse(startsAt) + cfg.termDays * DAY);
          if (p)
            run("UPDATE placements SET expires_at=? WHERE id=?", expiry, id);
          else
            run(
              "INSERT INTO placements VALUES(?,?,?,?)",
              id,
              u.id,
              expiry,
              stamp(now()),
            );
          run(
            "INSERT INTO placement_terms VALUES(?,?,?,?,?)",
            randomUUID(),
            id,
            startsAt,
            expiry,
            JSON.stringify(d.cityIds),
          );
          if (Date.parse(startsAt) <= now()) {
            run("DELETE FROM placement_cities WHERE placement_id=?", id);
            for (const cityId of d.cityIds)
              run("INSERT INTO placement_cities VALUES(?,?)", id, cityId);
          }
          run(
            "INSERT INTO wallet_entries VALUES(?,?,?,?,?,?)",
            randomUUID(),
            u.id,
            -cost,
            renewal ? "demo_renewal" : "demo_placement",
            randomUUID(),
            stamp(now()),
          );
          return placementShape(get("SELECT * FROM placements WHERE id=?", id));
        });
        return json(res, 201, {
          placement: result,
          wallet: wallet(u.id),
          mode: "DEMO",
        });
      }
      if (method === "POST" && path === "/api/metrics") {
        rate(req, "metrics", 120);
        const d = await body(req);
        exact(d, ["profileId", "cityId", "kind"]);
        if (!["impression", "click"].includes(d.kind))
          fail(400, "INVALID_METRIC", "Invalid metric.");
        const p = get(
            "SELECT * FROM profiles WHERE id=? AND status='approved'",
            d.profileId,
          ),
          a = p && get("SELECT * FROM accounts WHERE id=?", p.user_id),
          placement = p && placementFor(p.user_id, d.cityId);
        if (!p || !activeMembership(a, now()) || !placement)
          return json(res, 200, { recorded: false, mode: "DEMO" });
        let visitor = cookies(req).avictria_visitor;
        if (!visitor || !/^[a-f0-9]{32}$/.test(visitor)) {
          visitor = randomBytes(16).toString("hex");
          res.setHeader(
            "Set-Cookie",
            `avictria_visitor=${visitor}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`,
          );
        }
        const r = run(
          "INSERT OR IGNORE INTO metrics VALUES(?,?,?,?,?,?)",
          randomUUID(),
          placement.id,
          d.cityId,
          d.kind,
          stamp(now()).slice(0, 10),
          hash(userFor(req)?.id || visitor),
        );
        return json(res, 201, { recorded: !!r.changes, mode: "DEMO" });
      }
      if (method === "GET" && path === "/api/chat/threads") {
        const u = requireUser(req),
          threads = all(
            "SELECT * FROM threads WHERE member_a=? OR member_b=? ORDER BY created_at DESC",
            u.id,
            u.id,
          ).map((t) => threadShape(t, u));
        return json(res, 200, {
          threads,
          unread: threads.reduce((n, t) => n + t.unread, 0),
          mode: "DEMO",
        });
      }
      if (method === "POST" && path === "/api/chat/threads") {
        const d = await body(req),
          u = requireUser(req, undefined, true);
        exact(d, ["targetUserId"]);
        const target = get("SELECT * FROM accounts WHERE id=?", d.targetUserId);
        if (!target || target.id === u.id || target.role === "admin")
          fail(400, "INVALID_TARGET", "Choose another directory member.");
        const pair = [u.id, target.id].sort(),
          key = pair.join(":");
        let t = get("SELECT * FROM threads WHERE pair_key=?", key);
        sendAllowed(t || { member_a: pair[0], member_b: pair[1] }, u);
        if (!t) {
          const id = randomUUID();
          run(
            "INSERT INTO threads VALUES(?,?,?,?,?)",
            id,
            key,
            pair[0],
            pair[1],
            stamp(now()),
          );
          t = get("SELECT * FROM threads WHERE id=?", id);
        }
        return json(res, 201, { thread: threadShape(t, u), mode: "DEMO" });
      }
      const threadRoute =
        /^\/api\/chat\/threads\/([^/]+)(?:\/(messages|read|location-preview))?$/.exec(
          path,
        );
      if (threadRoute) {
        const u = requireUser(req),
          t = threadFor(threadRoute[1], u),
          action = threadRoute[2];
        if (method === "GET" && !action) {
          const messages = all(
            "SELECT m.*,a.platform_vai FROM messages m JOIN accounts a ON a.id=m.sender_id WHERE m.thread_id=? ORDER BY m.created_at,m.rowid",
            t.id,
          ).map((m) => ({
            id: m.id,
            text: m.text,
            senderId: m.sender_id,
            senderVai: formatVai(m.platform_vai),
            location: parse(m.location),
            createdAt: m.created_at,
          }));
          return json(res, 200, {
            thread: threadShape(t, u),
            messages,
            other: otherShape(otherId(t, u), u),
            mode: "DEMO",
          });
        }
        if (method === "POST" && action === "read") {
          exact(await body(req), []);
          run(
            "INSERT OR REPLACE INTO thread_reads VALUES(?,?,?)",
            u.id,
            t.id,
            String(
              get(
                "SELECT coalesce(max(rowid),0) AS n FROM messages WHERE thread_id=?",
                t.id,
              ).n,
            ),
          );
          return json(res, 200, { ok: true });
        }
        if (method === "POST" && action === "location-preview") {
          const d = await body(req);
          sendAllowed(t, requireUser(req));
          exact(d, ["latitude", "longitude"]);
          const location = {
              latitude: number(d.latitude, -90, 90),
              longitude: number(d.longitude, -180, 180),
            },
            token = randomBytes(24).toString("hex");
          run(
            "INSERT INTO location_previews VALUES(?,?,?,?,?,NULL)",
            hash(token),
            u.id,
            t.id,
            JSON.stringify(location),
            now() + 2 * 60000,
          );
          return json(res, 200, {
            previewToken: token,
            location,
            expiresAt: stamp(now() + 2 * 60000),
            mode: "DEMO",
          });
        }
        if (method === "POST" && action === "messages") {
          rate(req, `message:${u.id}`, 60);
          const d = await body(req);
          sendAllowed(t, requireUser(req));
          exact(d, ["text", "location", "previewToken", "consent"]);
          if (!!d.text === !!d.location)
            fail(
              400,
              "MESSAGE_KIND",
              "Send text or an explicitly permitted location snapshot.",
            );
          let messageText = null,
            location = null,
            previewHash = null;
          if (d.text) {
            messageText = text(d.text, 4000);
            if (config().blockOffsite && contactFlags(messageText).length)
              fail(
                422,
                "CONTACT_BLOCKED",
                "Phone numbers, email addresses and off-site contact handles are blocked.",
              );
            if (d.previewToken || d.consent)
              fail(
                400,
                "MESSAGE_KIND",
                "Location permission cannot accompany text.",
              );
          } else {
            exact(d.location, ["latitude", "longitude"]);
            location = {
              latitude: number(d.location.latitude, -90, 90),
              longitude: number(d.location.longitude, -180, 180),
            };
            const preview = get(
              "SELECT * FROM location_previews WHERE token_hash=?",
              hash(String(d.previewToken || "")),
            );
            if (
              d.consent !== true ||
              !preview ||
              preview.user_id !== u.id ||
              preview.thread_id !== t.id ||
              preview.expires_at <= now() ||
              preview.consumed_at ||
              preview.location !== JSON.stringify(location)
            )
              fail(
                403,
                "LOCATION_CONSENT_REQUIRED",
                "Preview this exact location, then explicitly allow sharing.",
              );
            previewHash = preview.token_hash;
          }
          const id = randomUUID();
          transaction(() => {
            sendAllowed(t, requireUser(req));
            if (previewHash)
              run(
                "UPDATE location_previews SET consumed_at=? WHERE token_hash=?",
                now(),
                previewHash,
              );
            run(
              "INSERT INTO messages VALUES(?,?,?,?,?,?)",
              id,
              t.id,
              u.id,
              messageText,
              location ? JSON.stringify(location) : null,
              stamp(now()),
            );
          });
          return json(res, 201, {
            message: {
              id,
              text: messageText,
              senderId: u.id,
              senderVai: formatVai(u.platform_vai),
              location,
              createdAt: stamp(now()),
            },
            mode: "DEMO",
          });
        }
      }
      if (method === "POST" && path === "/api/blocks") {
        const d = await body(req),
          u = requireUser(req);
        exact(d, ["targetUserId"]);
        if (
          d.targetUserId === u.id ||
          !get("SELECT 1 FROM accounts WHERE id=?", d.targetUserId)
        )
          fail(400, "INVALID_TARGET", "Invalid member.");
        run("INSERT OR IGNORE INTO blocks VALUES(?,?)", u.id, d.targetUserId);
        return json(res, 201, { ok: true });
      }
      const block = /^\/api\/blocks\/([^/]+)$/.exec(path);
      if (method === "DELETE" && block) {
        const u = requireUser(req);
        run(
          "DELETE FROM blocks WHERE owner_id=? AND target_id=?",
          u.id,
          block[1],
        );
        return json(res, 200, { ok: true });
      }
      if (method === "POST" && path === "/api/reports") {
        rate(req, "reports", 10);
        const u = userFor(req),
          d = await body(req);
        exact(d, ["type", "details", "targetUserId"]);
        if (!["abuse", "trafficking"].includes(d.type))
          fail(400, "INVALID_REPORT", "Choose abuse or trafficking.");
        if (
          d.targetUserId &&
          !get("SELECT 1 FROM accounts WHERE id=?", d.targetUserId)
        )
          fail(400, "INVALID_TARGET", "Invalid report subject.");
        const id = randomUUID();
        run(
          "INSERT INTO reports(id,reporter_id,target_id,type,details,priority,created_at) VALUES(?,?,?,?,?,?,?)",
          id,
          u?.id || null,
          d.targetUserId || null,
          d.type,
          text(d.details, 5000),
          d.type === "trafficking" ? "priority" : "normal",
          stamp(now()),
        );
        return json(res, 201, {
          id,
          status: "new",
          priority: d.type === "trafficking" ? "priority" : "normal",
          mode: "DEMO",
          notice:
            "Saved to this local DEMO admin queue. No external report or emergency notification was sent.",
        });
      }
      if (
        method === "POST" &&
        [
          "/api/newsletter",
          "/api/partnerships",
          "/api/support",
          "/api/leads",
        ].includes(path)
      ) {
        rate(req, "leads", 10);
        const d = await body(req);
        exact(d, ["kind", "email", "name", "message"]);
        const kind =
          path === "/api/leads"
            ? d.kind
            : {
                "/api/newsletter": "newsletter",
                "/api/partnerships": "partnership",
                "/api/support": "support",
              }[path];
        if (!["newsletter", "partnership", "support"].includes(kind))
          fail(400, "INVALID_LEAD", "Invalid enquiry type.");
        const e = email(d.email),
          message = kind === "newsletter" ? "" : text(d.message, 3000),
          id = randomUUID();
        run(
          "INSERT INTO leads VALUES(?,?,?,?,?,?)",
          id,
          kind,
          e,
          d.name ? text(d.name, 100) : "",
          message,
          stamp(now()),
        );
        return json(res, 201, {
          id,
          mode: "DEMO",
          notice: "Saved locally for DEMO admin review. No email was sent.",
        });
      }
      if (path.startsWith("/api/admin")) {
        const admin = requireUser(req, "admin");
        if (method === "GET" && path === "/api/admin") {
          processReminders();
          return json(res, 200, {
            moderation: all(
              "SELECT * FROM moderation ORDER BY created_at DESC",
            ).map((r) => ({
              ...r,
              userId: r.user_id,
              payload: parse(r.payload),
              flags: parse(r.flags),
            })),
            reports: all(
              "SELECT * FROM reports ORDER BY priority DESC,created_at DESC",
            ),
            leads: all("SELECT * FROM leads ORDER BY created_at DESC"),
            config: config(),
            cities: cities(),
            categories: categories(),
            cms: pages(true),
            members: all("SELECT * FROM accounts").map((u) =>
              publicUser(u, now()),
            ),
            mode: "DEMO",
          });
        }
        const mod = /^\/api\/admin\/moderation\/([^/]+)$/.exec(path);
        if (method === "POST" && mod) {
          const d = await body(req);
          exact(d, ["action", "note"]);
          const row = get("SELECT * FROM moderation WHERE id=?", mod[1]);
          if (!row || row.status !== "pending")
            fail(409, "NOT_PENDING", "This item is no longer pending.");
          if (!["approve", "reject"].includes(d.action))
            fail(400, "INVALID_ACTION", "Approve or reject this item.");
          const note = text(d.note, 1000);
          if (d.action === "approve") {
            const owner = get("SELECT * FROM accounts WHERE id=?", row.user_id),
              flags = moderationFlags(
                parse(row.payload),
                config().moderationWords,
              );
            if (!activeMembership(owner, now()) || flags.length)
              fail(
                409,
                "MODERATION_HELD",
                "Flagged content or an inactive member cannot be published. Request an edit.",
              );
          }
          transaction(() => {
            if (d.action === "approve") approveProfile(row);
            run(
              "UPDATE moderation SET status=?,action_note=?,reviewer_id=? WHERE id=?",
              d.action === "approve" ? "approved" : "rejected",
              note,
              admin.id,
              row.id,
            );
          });
          return json(res, 200, { ok: true });
        }
        const report = /^\/api\/admin\/reports\/([^/]+)$/.exec(path);
        if (method === "POST" && report) {
          const d = await body(req);
          exact(d, ["action", "note"]);
          if (!["resolved", "dismissed", "investigating"].includes(d.action))
            fail(400, "INVALID_ACTION", "Choose a review action.");
          if (!get("SELECT 1 FROM reports WHERE id=?", report[1]))
            fail(404, "REPORT_NOT_FOUND", "Report not found.");
          run(
            "UPDATE reports SET status=?,action_note=?,reviewer_id=? WHERE id=?",
            d.action,
            text(d.note, 1000),
            admin.id,
            report[1],
          );
          return json(res, 200, { ok: true });
        }
        const member = /^\/api\/admin\/members\/([^/]+)$/.exec(path);
        if (method === "POST" && member) {
          const d = await body(req);
          exact(d, ["active"]);
          if (
            typeof d.active !== "boolean" ||
            !get("SELECT platform_vai FROM accounts WHERE id=?", member[1])
              ?.platform_vai
          )
            fail(
              400,
              "INVALID_MEMBER",
              "Choose a member with a DEMO credential.",
            );
          run(
            "UPDATE accounts SET active_until=? WHERE id=?",
            stamp(now() + (d.active ? 365 * DAY : -DAY)),
            member[1],
          );
          return json(res, 200, { ok: true, mode: "DEMO" });
        }
        if (method === "POST" && path === "/api/admin/config") {
          const d = await body(req),
            allowed = [
              "topupMin",
              "topupMax",
              "creditsPerDollar",
              "cityCost",
              "termDays",
              "reminderDays",
              "verifiedDefault",
              "blockOffsite",
              "moderationWords",
            ];
          exact(d, allowed);
          const c = { ...config(), ...d };
          for (const k of ["topupMin", "topupMax", "cityCost"])
            c[k] = number(c[k], 1, 100000, true);
          c.creditsPerDollar = number(c.creditsPerDollar, 0.01, 100000);
          c.termDays = number(c.termDays, 1, 365, true);
          c.reminderDays = number(c.reminderDays, 0, c.termDays, true);
          if (
            c.topupMax < c.topupMin ||
            !["boolean"].includes(typeof c.verifiedDefault) ||
            typeof c.blockOffsite !== "boolean" ||
            !Array.isArray(c.moderationWords) ||
            c.moderationWords.length > 100 ||
            c.moderationWords.some(
              (w) => typeof w !== "string" || w.length > 80,
            )
          )
            fail(400, "INVALID_CONFIG", "Check the configuration values.");
          transaction(() => {
            for (const k of Object.keys(d))
              run(
                "UPDATE config SET value=? WHERE key=?",
                JSON.stringify(c[k]),
                k,
              );
          });
          return json(res, 200, { config: config(), mode: "DEMO" });
        }
        if (method === "POST" && path === "/api/admin/cities") {
          const d = await body(req);
          exact(d, [
            "id",
            "name",
            "slug",
            "country",
            "countrySlug",
            "state",
            "stateSlug",
          ]);
          const id = d.id ? text(d.id, 80) : slug(text(d.name, 80));
          for (const key of ["name", "country", "state"])
            d[key] = text(d[key], 100);
          run(
            "INSERT INTO cities VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,slug=excluded.slug,country=excluded.country,country_slug=excluded.country_slug,state=excluded.state,state_slug=excluded.state_slug",
            id,
            d.name,
            slug(d.slug || d.name),
            d.country,
            slug(d.countrySlug || d.country),
            d.state,
            slug(d.stateSlug || d.state),
          );
          return json(res, 201, { cities: cities() });
        }
        if (method === "POST" && path === "/api/admin/categories") {
          const d = await body(req);
          exact(d, ["id", "name", "slug", "description"]);
          const name = text(d.name, 80),
            id = d.id ? text(d.id, 80) : slug(name);
          run(
            "INSERT INTO categories VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,slug=excluded.slug,description=excluded.description",
            id,
            name,
            slug(d.slug || name),
            text(d.description, 500),
          );
          return json(res, 201, { categories: categories() });
        }
        if (method === "POST" && path === "/api/admin/cms") {
          const d = await body(req);
          exact(d, [
            "id",
            "kind",
            "type",
            "slug",
            "title",
            "body",
            "published",
          ]);
          const kind = d.kind || d.type;
          if (
            !["blog", "guide", "glossary", "legal"].includes(kind) ||
            typeof d.published !== "boolean"
          )
            fail(
              400,
              "INVALID_CMS",
              "Choose a content type and publication state.",
            );
          const title = text(d.title, 150),
            content = text(d.body, 15000),
            cmsSlug = slug(text(d.slug, 150));
          if (d.published && content.includes("[COPY PENDING]"))
            fail(
              409,
              "COPY_PENDING",
              "Copy marked pending cannot be published.",
            );
          run(
            "INSERT INTO cms VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,slug=excluded.slug,title=excluded.title,body=excluded.body,published=excluded.published",
            d.id || randomUUID(),
            kind,
            cmsSlug,
            title,
            content,
            Number(d.published),
          );
          return json(res, 201, { cms: pages(true) });
        }
        if (method === "POST" && path === "/api/admin/reminders") {
          exact(await body(req), []);
          return json(res, 200, {
            created: processReminders(),
            mode: "DEMO",
            notice: "Local inbox reminders only. No email or push sent.",
          });
        }
      }
      if (method === "GET" && path === "/robots.txt") {
        res.writeHead(200, {
          "Content-Type": "text/plain; charset=utf-8",
          "X-Robots-Tag": "noindex, nofollow",
        });
        return res.end("User-agent: *\nDisallow: /\n");
      }
      if (method === "GET" && path === "/sitemap.xml") {
        res.writeHead(200, {
          "Content-Type": "application/xml; charset=utf-8",
        });
        const paths = [
          "/",
          "/search",
          "/locations",
          "/advertise",
          "/blog",
          "/faq",
          "/support",
          "/report-trafficking",
          ...cities().map(
            (c) => `/escorts/${c.countrySlug}/${c.stateSlug}/${c.slug}`,
          ),
          ...cities().map(
            (c) => `/escorts/${c.countrySlug}/${c.stateSlug}/${c.slug}/guide`,
          ),
          ...categories().map((c) => `/categories/${c.slug}`),
          ...pages(false)
            .filter((p) => p.published)
            .map((p) =>
              p.kind === "guide"
                ? `/blog/${p.slug}`
                : p.kind === "glossary"
                  ? `/glossary/${p.slug}`
                  : `/blog/${p.slug}`,
            ),
          ...search(new URLSearchParams("pageSize=30"), null).profiles.map(
            (p) => `/profile/${p.slug}`,
          ),
        ];
        return res.end(
          `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...new Set(paths)].map((p) => `<url><loc>${appOrigin}${p}</loc></url>`).join("")}</urlset>`,
        );
      }
      fail(404, "NOT_FOUND", "Endpoint not found.");
    } catch (e) {
      if (e instanceof ApiError)
        return json(res, e.status, {
          error: e.message,
          code: e.code,
          mode: "DEMO",
        });
      if (
        e?.code === "ERR_SQLITE_ERROR" &&
        String(e.message).includes("UNIQUE constraint")
      )
        return json(res, 409, {
          error: "This record already exists.",
          code: "CONFLICT",
          mode: "DEMO",
        });
      json(res, 500, {
        error: "The local DEMO operation failed.",
        code: "INTERNAL_ERROR",
        mode: "DEMO",
      });
    }
  }
  const server = createServer(handler);
  let reminderTimer;
  server.on("listening", () => {
    reminderTimer = setInterval(processReminders, 60000);
    reminderTimer.unref();
  });
  server.on("close", () => clearInterval(reminderTimer));
  return {
    server,
    db,
    processReminders,
    close: () =>
      new Promise((resolve) => {
        if (server.listening)
          server.close(() => {
            db.close();
            resolve();
          });
        else {
          db.close();
          resolve();
        }
      }),
  };
}

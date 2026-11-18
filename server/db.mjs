import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export const DEMO_PASSWORD = "DemoPass123!";
export const hashPassword = (password) => {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
};
export const DEFAULT_CONFIG = {
  topupMin: 5,
  topupMax: 500,
  creditsPerDollar: 1,
  cityCost: 10,
  termDays: 7,
  reminderDays: 2,
  verifiedDefault: true,
  blockOffsite: true,
  moderationWords: ["explicit service", "price per act", "buy sex"],
  mode: "DEMO",
  pricesApproved: false,
  currencyLabel: "DEMO credits",
  courtesyHours: 0,
  ethnicityPages: false,
};
export function openDatabase(dbPath, now = Date.now()) {
  if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('provider','client','admin')),platform_vai TEXT UNIQUE,level TEXT,active_until TEXT,originating INTEGER NOT NULL DEFAULT 0,masked_prior TEXT NOT NULL DEFAULT '[]',created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES accounts(id),expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS vai_challenges(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES accounts(id),session_hash TEXT NOT NULL,expires_at INTEGER NOT NULL,consumed_at INTEGER);
    CREATE TABLE IF NOT EXISTS cities(id TEXT PRIMARY KEY,name TEXT NOT NULL,slug TEXT NOT NULL,country TEXT NOT NULL,country_slug TEXT NOT NULL,state TEXT NOT NULL,state_slug TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS categories(id TEXT PRIMARY KEY,name TEXT NOT NULL,slug TEXT UNIQUE NOT NULL,description TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS cms(id TEXT PRIMARY KEY,kind TEXT NOT NULL,slug TEXT UNIQUE NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,published INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY,user_id TEXT UNIQUE NOT NULL REFERENCES accounts(id),slug TEXT UNIQUE NOT NULL,name TEXT NOT NULL,title TEXT NOT NULL,city_id TEXT NOT NULL REFERENCES cities(id),gender TEXT NOT NULL,rate REAL NOT NULL,categories TEXT NOT NULL,caters_to TEXT NOT NULL,ethnicity TEXT NOT NULL DEFAULT '',bio TEXT NOT NULL,available INTEGER NOT NULL DEFAULT 0,touring TEXT NOT NULL DEFAULT '[]',booking_link TEXT,hide_rates INTEGER NOT NULL DEFAULT 0,show_reviews_visitors INTEGER NOT NULL DEFAULT 0,require_history INTEGER NOT NULL DEFAULT 0,min_client_score REAL NOT NULL DEFAULT 0,attributes TEXT NOT NULL DEFAULT '{}',gallery TEXT NOT NULL DEFAULT '[]',external_reviews TEXT NOT NULL DEFAULT '[]',incall INTEGER NOT NULL DEFAULT 1,outcall INTEGER NOT NULL DEFAULT 1,status TEXT NOT NULL DEFAULT 'pending',updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS demo_reviews(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES accounts(id),reviewer_vai TEXT NOT NULL,ratings TEXT NOT NULL,comment TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS threads(id TEXT PRIMARY KEY,pair_key TEXT UNIQUE NOT NULL,member_a TEXT NOT NULL REFERENCES accounts(id),member_b TEXT NOT NULL REFERENCES accounts(id),created_at TEXT NOT NULL,CHECK(member_a<>member_b));
    CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,thread_id TEXT NOT NULL REFERENCES threads(id),sender_id TEXT NOT NULL REFERENCES accounts(id),text TEXT,location TEXT,created_at TEXT NOT NULL,CHECK((text IS NULL)<>(location IS NULL)));
    CREATE TABLE IF NOT EXISTS thread_reads(user_id TEXT REFERENCES accounts(id),thread_id TEXT REFERENCES threads(id),last_read TEXT NOT NULL,PRIMARY KEY(user_id,thread_id));
    CREATE TABLE IF NOT EXISTS blocks(owner_id TEXT REFERENCES accounts(id),target_id TEXT REFERENCES accounts(id),PRIMARY KEY(owner_id,target_id),CHECK(owner_id<>target_id));
    CREATE TABLE IF NOT EXISTS location_previews(token_hash TEXT PRIMARY KEY,user_id TEXT REFERENCES accounts(id),thread_id TEXT REFERENCES threads(id),location TEXT NOT NULL,expires_at INTEGER NOT NULL,consumed_at INTEGER);
    CREATE TABLE IF NOT EXISTS wallet_entries(id TEXT PRIMARY KEY,user_id TEXT REFERENCES accounts(id),delta INTEGER NOT NULL,kind TEXT NOT NULL,ref TEXT UNIQUE NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS placements(id TEXT PRIMARY KEY,user_id TEXT UNIQUE NOT NULL REFERENCES accounts(id),expires_at TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS placement_terms(id TEXT PRIMARY KEY,placement_id TEXT NOT NULL REFERENCES placements(id),starts_at TEXT NOT NULL,ends_at TEXT NOT NULL,city_ids TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS placement_cities(placement_id TEXT REFERENCES placements(id),city_id TEXT REFERENCES cities(id),PRIMARY KEY(placement_id,city_id));
    CREATE TABLE IF NOT EXISTS metrics(id TEXT PRIMARY KEY,placement_id TEXT REFERENCES placements(id),city_id TEXT REFERENCES cities(id),kind TEXT NOT NULL CHECK(kind IN ('impression','click')),day TEXT NOT NULL,visitor_hash TEXT NOT NULL,UNIQUE(placement_id,city_id,kind,day,visitor_hash));
    CREATE TABLE IF NOT EXISTS reminders(id TEXT PRIMARY KEY,placement_id TEXT REFERENCES placements(id),expires_at TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(placement_id,expires_at));
    CREATE TABLE IF NOT EXISTS moderation(id TEXT PRIMARY KEY,user_id TEXT REFERENCES accounts(id),payload TEXT NOT NULL,status TEXT NOT NULL,flags TEXT NOT NULL,action_note TEXT,reviewer_id TEXT REFERENCES accounts(id),created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,reporter_id TEXT REFERENCES accounts(id),target_id TEXT REFERENCES accounts(id),type TEXT NOT NULL,details TEXT NOT NULL,priority TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'new',action_note TEXT,reviewer_id TEXT REFERENCES accounts(id),created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS leads(id TEXT PRIMARY KEY,kind TEXT NOT NULL,email TEXT NOT NULL,name TEXT NOT NULL DEFAULT '',message TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS payment_receipts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES accounts(id),credits INTEGER NOT NULL,dollar_quote REAL NOT NULL,credits_per_dollar REAL NOT NULL,mode TEXT NOT NULL CHECK(mode='DEMO'),created_at TEXT NOT NULL);
  `);
  // Forward-compatible local fixture upgrade; never discard an existing DEMO database.
  for (const p of db
    .prepare(
      "SELECT p.* FROM placements p WHERE NOT EXISTS(SELECT 1 FROM placement_terms t WHERE t.placement_id=p.id)",
    )
    .all()) {
    const cityIds = db
      .prepare("SELECT city_id FROM placement_cities WHERE placement_id=?")
      .all(p.id)
      .map((r) => r.city_id);
    db.prepare("INSERT INTO placement_terms VALUES(?,?,?,?,?)").run(
      `legacy-${p.id}`,
      p.id,
      p.created_at,
      p.expires_at,
      JSON.stringify(cityIds),
    );
  }
  if (db.prepare("SELECT COUNT(*) AS n FROM accounts").get().n) return db;
  const date = new Date(now).toISOString(),
    future = new Date(now + 365 * 86400000).toISOString();
  const insertAccount = db.prepare(
    "INSERT INTO accounts VALUES(?,?,?,?,?,?,?,?,?,?)",
  );
  const passwordHash = hashPassword(DEMO_PASSWORD);
  for (const [id, email, role, num] of [
    ["provider-1", "provider@demo.test", "provider", "DMO10001"],
    ["client-1", "client@demo.test", "client", "DMO90001"],
    ["admin-1", "admin@demo.test", "admin", "DMO99001"],
    ["client-2", "outsider@demo.test", "client", "DMO90002"],
    ["lapsed-1", "lapsed@demo.test", "client", "DMO90003"],
  ])
    insertAccount.run(
      id,
      email,
      passwordHash,
      role,
      num,
      "PRO",
      id === "lapsed-1" ? new Date(now - 86400000).toISOString() : future,
      1,
      '["XXX-XX987"]',
      date,
    );
  const cityRows = [
    [
      "new-york",
      "New York",
      "United States",
      "united-states",
      "New York",
      "new-york",
    ],
    [
      "los-angeles",
      "Los Angeles",
      "United States",
      "united-states",
      "California",
      "california",
    ],
    ["miami", "Miami", "United States", "united-states", "Florida", "florida"],
    [
      "chicago",
      "Chicago",
      "United States",
      "united-states",
      "Illinois",
      "illinois",
    ],
    [
      "london",
      "London",
      "United Kingdom",
      "united-kingdom",
      "London",
      "london",
    ],
    ["toronto", "Toronto", "Canada", "canada", "Ontario", "ontario"],
  ];
  const cityInsert = db.prepare("INSERT INTO cities VALUES(?,?,?,?,?,?,?)");
  cityRows.forEach(([id, name, country, countrySlug, state, stateSlug]) =>
    cityInsert.run(id, name, id, country, countrySlug, state, stateSlug),
  );
  const catInsert = db.prepare("INSERT INTO categories VALUES(?,?,?,?)");
  [
    ["gfe", "GFE", "Conversation and companionship."],
    ["vip", "VIP", "Company for a special occasion."],
    ["overnight", "Overnight", "Extended companionship by arrangement."],
    ["massage", "Massage", "Wellness and relaxation."],
  ].forEach(([id, name, desc]) => catInsert.run(id, name, id, desc));
  const configInsert = db.prepare("INSERT INTO config VALUES(?,?)");
  Object.entries(DEFAULT_CONFIG).forEach(([k, v]) =>
    configInsert.run(k, JSON.stringify(v)),
  );
  const names = [
    "Aster",
    "Rowan",
    "Sage",
    "Jules",
    "Indigo",
    "Harper",
    "Ember",
    "River",
    "Aspen",
    "Cove",
    "Briar",
    "Sky",
    "Morgan",
    "Quinn",
    "Avery",
    "Rory",
    "Reese",
    "Parker",
    "Blair",
    "Finley",
  ];
  const genders = ["Female", "Male", "Trans", "Non-binary"];
  const profileInsert = db.prepare(
    `INSERT INTO profiles VALUES(${Array(26).fill("?").join(",")})`,
  );
  const reviewInsert = db.prepare(
    "INSERT INTO demo_reviews VALUES(?,?,?,?,?,?)",
  );
  for (let i = 0; i < 20; i++) {
    const userId = i === 0 ? "provider-1" : `provider-${i + 1}`;
    if (i)
      insertAccount.run(
        userId,
        `provider${i + 1}@demo.test`,
        passwordHash,
        "provider",
        `DMO${10001 + i}`,
        "PRO",
        future,
        1,
        "[]",
        date,
      );
    const cityId = cityRows[i % 6][0],
      cats = i % 2 ? ["gfe", "overnight"] : ["gfe", "vip"];
    if (i % 5 === 0) cats.push("massage");
    const updated = new Date(now - i * 3600000).toISOString();
    profileInsert.run(
      `profile-${i + 1}`,
      userId,
      `demo-${names[i].toLowerCase()}`,
      `DEMO ${names[i]}`,
      "Thoughtful company, at your pace",
      cityId,
      genders[i % 4],
      180 + i * 10,
      JSON.stringify(cats),
      JSON.stringify(i % 2 ? ["Men", "Women", "Couples"] : ["All"]),
      "Not specified",
      "Synthetic DEMO profile for testing the directory. No real person is represented. Share your plans through Chat and agree on boundaries together.",
      i % 3 === 0 ? 1 : 0,
      JSON.stringify(
        i % 4 === 0
          ? [{ cityId: "miami", from: "2026-11-18", to: "2027-11-18" }]
          : [],
      ),
      i % 3 === 0 ? "https://vairify.io/" : null,
      i % 5 === 0 ? 1 : 0,
      i % 4 === 0 ? 0 : 1,
      0,
      0,
      JSON.stringify({
        age: 25 + (i % 20),
        height: `${165 + (i % 20)} cm`,
        languages: ["English"],
      }),
      "[]",
      JSON.stringify(
        i % 3 === 0
          ? [
              {
                url: "https://example.com/demo-review",
                caption: "DEMO external reference; separate from TruRevu.",
              },
            ]
          : [],
      ),
      1,
      1,
      "approved",
      updated,
    );
    if (i % 4 !== 3)
      for (let j = 0; j < 2; j++)
        reviewInsert.run(
          `review-${i}-${j}`,
          userId,
          `DMO${80001 + i * 2 + j}`,
          JSON.stringify({
            punctuality: 5,
            attitude: 4 + j,
            communication: 5,
            experience: 4 + j,
          }),
          "Synthetic DEMO encounter review. No real encounter or identity check occurred.",
          updated,
        );
  }
  reviewInsert.run(
    "client-review-1",
    "client-1",
    "DMO10001",
    JSON.stringify({
      punctuality: 5,
      attitude: 5,
      communication: 4,
      financialCompliance: 5,
    }),
    "Synthetic DEMO client history for screening tests.",
    date,
  );
  const cmsInsert = db.prepare("INSERT INTO cms VALUES(?,?,?,?,?,?)");
  [
    [
      "blog",
      "respectful-conversations",
      "A thoughtful first message",
      "DEMO editorial copy. Read the profile, explain your plans clearly and respect the other person’s boundaries.",
    ],
    [
      "glossary",
      "incall",
      "Incall",
      "DEMO glossary copy. A meeting at a location arranged by the provider. Confirm details in Chat.",
    ],
    [
      "glossary",
      "outcall",
      "Outcall",
      "DEMO glossary copy. A provider travels to a mutually agreed location.",
    ],
    [
      "glossary",
      "gfe",
      "GFE",
      "DEMO glossary copy. A directory category for conversation and date-style companionship.",
    ],
  ].forEach(([kind, slug, title, body]) =>
    cmsInsert.run(slug, kind, slug, title, body, 1),
  );
  for (const city of cityRows)
    cmsInsert.run(
      `guide-${city[0]}`,
      "guide",
      `guide-${city[0]}`,
      `${city[1]} city guide`,
      "DEMO editorial placeholder. Plan transport, choose a mutually agreed setting and confirm plans in Chat. Final city-specific copy is pending.",
      1,
    );
  for (const slug of ["terms", "privacy", "advertiser-terms", "legal-notices"])
    cmsInsert.run(
      slug,
      "legal",
      slug,
      slug
        .split("-")
        .map((s) => s[0].toUpperCase() + s.slice(1))
        .join(" "),
      "[COPY PENDING] This local DEMO is not open for real accounts, advertising, verification or payment. Final legal copy must be supplied and reviewed before production.",
      0,
    );
  // Synthetic sponsored placement and wallet credit establish browsing fixtures, not a purchase.
  db.prepare("INSERT INTO placements VALUES(?,?,?,?)").run(
    "placement-demo-1",
    "provider-1",
    new Date(now + 5 * 86400000).toISOString(),
    date,
  );
  db.prepare("INSERT INTO placement_cities VALUES(?,?)").run(
    "placement-demo-1",
    "new-york",
  );
  db.prepare("INSERT INTO placement_terms VALUES(?,?,?,?,?)").run(
    "term-demo-1",
    "placement-demo-1",
    date,
    new Date(now + 5 * 86400000).toISOString(),
    '["new-york"]',
  );
  return db;
}

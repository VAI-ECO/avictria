import React, { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { VaiBadge } from "../packages/vai-platform-kit/chainpass/components.jsx";
import {
  TruRevuSummary,
  BookOnVairify,
} from "../packages/vai-platform-kit/vairify-addons/components.jsx";
import {
  AccountPage,
  DashboardPage,
  ChatPage,
  AdminPage,
} from "./pages/MemberPages.jsx";

const query = new URLSearchParams(window.location.search);
const route = decodeURI(window.location.pathname).replace(/\/$/, "") || "/";
const titleCase = (s) =>
  String(s || "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (x) => x.toUpperCase());
const cityName = (c) => c?.name || c?.city || "";
const categoryName = (c) => (typeof c === "string" ? c : c.name);
const categoryId = (c) => (typeof c === "string" ? c : c.slug || c.id);
const linkToCity = (c) =>
  `/escorts/${
    c.countrySlug ||
    String(c.country || "country")
      .toLowerCase()
      .replaceAll(" ", "-")
  }/${
    c.stateSlug ||
    String(c.state || "state")
      .toLowerCase()
      .replaceAll(" ", "-")
  }/${c.slug || cityName(c).toLowerCase().replaceAll(" ", "-")}`;
function Badge({ profile }) {
  return (
    <span className="badge verified">
      <VaiBadge
        identity={{ ...profile, active: profile.activeVai }}
        requiredLevel="PRO"
      />
    </span>
  );
}
function ProfileCard({ p, cityId }) {
  const label = p.name || p.displayName || "DEMO profile";
  const el = useRef(null);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        api("/metrics", {
          profileId: p.id,
          cityId: cityId || p.cityId,
          kind: "impression",
        }).catch(() => {});
        observer.disconnect();
      }
    });
    if (el.current) observer.observe(el.current);
    return () => observer.disconnect();
  }, [p.id, cityId]);
  async function record() {
    try {
      await api("/metrics", {
        profileId: p.id,
        cityId: cityId || p.cityId,
        kind: "click",
      });
    } catch {}
  }
  return (
    <article className="profile-card" ref={el}>
      <a
        className="portrait"
        href={"/profile/" + p.slug}
        onClick={record}
        style={{ "--portrait-hue": p.hue ?? ((label.length * 19) % 130) + 130 }}
        aria-label={"Open " + label}
      >
        <span className="sample">SYNTHETIC PROFILE</span>
        <span className="initials" aria-hidden="true">
          {label
            .replace(/DEMO\s*/gi, "")
            .trim()
            .split(" ")
            .map((s) => s[0])
            .slice(0, 2)
            .join("")}
        </span>
        {p.sponsored && <span className="sponsored">Sponsored</span>}
        {p.available && <span className="availability">● Available now</span>}
      </a>
      <div className="profile-card-body">
        <div className="row between">
          <a
            className="profile-name"
            href={"/profile/" + p.slug}
            onClick={record}
          >
            {label}
          </a>
          <span className="muted small">{p.gender}</span>
        </div>
        <p className="muted small">
          {p.city || p.cityName}{" "}
          {(Array.isArray(p.touring) ? p.touring.length > 0 : p.touring)
            ? "· Touring"
            : ""}
        </p>
        <Badge profile={p} />
        <div className="row between card-bottom">
          <span className="rating">
            <TruRevuSummary
              summary={{
                score: p.score,
                reviewCount: p.reviewCount,
                mode: "DEMO",
              }}
            />
            <small>TruRevu · DEMO</small>
          </span>
          <a
            className="text-link"
            href={"/chat?to=" + encodeURIComponent(p.userId || p.id)}
          >
            Chat ↗
          </a>
        </div>
      </div>
    </article>
  );
}
function Cards({ items, cityId }) {
  return (
    <div className="profile-grid">
      {items.map((p) => (
        <ProfileCard key={p.id} p={p} cityId={cityId} />
      ))}
    </div>
  );
}
function CitySearch({ catalog, large = false }) {
  return (
    <form className={"city-search " + (large ? "large" : "")} action="/search">
      <label htmlFor="city-search">Where would you like to browse?</label>
      <div className="row">
        <select id="city-search" name="city" defaultValue="">
          <option value="">All cities</option>
          {catalog.cities.map((c) => (
            <option key={c.id} value={c.id}>
              {cityName(c)}, {c.country}
            </option>
          ))}
        </select>
        <button className="button" type="submit">
          Explore directory <span aria-hidden="true">↗</span>
        </button>
      </div>
      <a href="/search" className="small muted">
        More filters
      </a>
    </form>
  );
}

function Home({ catalog }) {
  const [available, setAvailable] = useState([]),
    [recent, setRecent] = useState([]),
    [error, setError] = useState("");
  useEffect(() => {
    Promise.all([
      api("/search?available=true&pageSize=4"),
      api("/search?pageSize=4"),
    ])
      .then(([a, r]) => {
        setAvailable(a.profiles);
        setRecent(r.profiles);
      })
      .catch((e) => setError(e.message));
  }, []);
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">THE AVICTRIA DIRECTORY · DEMO</p>
          <h1>
            Connection starts
            <br />
            with confidence.
          </h1>
          <p className="lead">
            Browse independent profiles. Start a private conversation. Keep
            identity and encounter history in context.
          </p>
          <CitySearch catalog={catalog} large />
          <div className="popular">
            <span className="muted small">Popular cities</span>
            {catalog.cities.slice(0, 4).map((c) => (
              <a key={c.id} href={linkToCity(c)}>
                {cityName(c)}
              </a>
            ))}
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-ring r1" />
          <div className="art-ring r2" />
          <div className="art-card">
            <span>AVICTRIA</span>
            <div className="art-monogram">a.</div>
            <p>
              Identity. Conversation.
              <br />A little more clarity.
            </p>
            <small>DESIGN PLACEHOLDER / 01</small>
          </div>
          <span className="art-caption">
            An independent space for considered connections.
          </span>
        </div>
      </section>
      <section className="trust-strip">
        <div>
          <span>01</span>
          <p>
            Identity, in context
            <small>Active PRO status required to participate.</small>
          </p>
        </div>
        <div>
          <span>02</span>
          <p>
            Conversation stays here
            <small>Text Chat with private block and report controls.</small>
          </p>
        </div>
        <div>
          <span>03</span>
          <p>
            Encounter-backed reviews
            <small>TruRevu display uses labelled DEMO data.</small>
          </p>
        </div>
      </section>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section className="section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">IN THE MOMENT</p>
            <h2>Available now</h2>
          </div>
          <a className="text-link" href="/search?available=true">
            See all profiles ↗
          </a>
        </div>
        <Cards items={available} />
      </section>
      <section className="section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">THE DIRECTORY</p>
            <h2>Recently active</h2>
          </div>
          <a className="text-link" href="/search">
            Explore everyone ↗
          </a>
        </div>
        <Cards items={recent} />
      </section>
      <section className="section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">FIND YOUR OWN PACE</p>
            <h2>Browse by category</h2>
          </div>
        </div>
        <div className="category-grid">
          {catalog.categories.map((c, i) => (
            <a
              href={"/category/" + categoryId(c)}
              className="category-tile"
              key={categoryId(c)}
            >
              <span className="eyebrow">0{i + 1} / CATEGORY</span>
              <h3>{categoryName(c)}</h3>
              <p>{c.description || "Explore profiles in this category."}</p>
              <span className="arrow">↗</span>
            </a>
          ))}
        </div>
      </section>
      <section className="section split-section">
        <div>
          <p className="eyebrow">A CHANGE OF SCENE</p>
          <h2>Discover a city.</h2>
          <p className="muted">
            Explore the local directory and practical city guides.
          </p>
          <a className="text-link" href="/locations">
            All locations ↗
          </a>
          <p className="country-picks">
            {[...new Set(catalog.cities.map((c) => c.country))].map(
              (country) => (
                <a
                  key={country}
                  href={
                    "/escorts/" +
                    catalog.cities.find((c) => c.country === country)
                      .countrySlug
                  }
                >
                  {country} ↗
                </a>
              ),
            )}
          </p>
        </div>
        <div className="city-links">
          {catalog.cities.map((c) => (
            <a key={c.id} href={linkToCity(c)}>
              <span>{cityName(c)}</span>
              <small>{c.country}</small>
              <span>↗</span>
            </a>
          ))}
        </div>
      </section>
      <section className="section tips">
        <p className="eyebrow">BEFORE YOU CONNECT</p>
        <h2>A considered approach.</h2>
        <div className="three-col">
          <div>
            <h3>Read the whole profile</h3>
            <p>
              Review availability, preferences and boundaries before starting a
              conversation.
            </p>
          </div>
          <div>
            <h3>Keep personal details private</h3>
            <p>
              Use Chat. Avoid sharing documents, account credentials or off-site
              contact details.
            </p>
          </div>
          <div>
            <h3>Respect a change of mind</h3>
            <p>
              A listing or a conversation is never consent to a meeting. Either
              person can choose to stop.
            </p>
          </div>
        </div>
      </section>
      <section className="section two-col">
        <div>
          <p className="eyebrow">A LITTLE MORE INFORMATION</p>
          <h2>Before you ask.</h2>
          <FAQ catalog={catalog} />
        </div>
        <Newsletter />
      </section>
      <section className="about-note">
        <p className="eyebrow">ABOUT AVICTRIA</p>
        <h2>
          Independent profiles.
          <br />
          Shared standards.
        </h2>
        <p>
          Avictria is being built as a directory with ChainPass identity,
          private Chat and VAIRIFY’s TruRevu review layer. This private
          demonstration uses synthetic accounts, simulated verification and test
          credits.
        </p>
        <a href="/about" className="text-link">
          Learn about the demonstration ↗
        </a>
      </section>
    </>
  );
}

function FAQ({ catalog }) {
  const defaults = [
    {
      question: "What does the V.A.I. badge mean here?",
      answer:
        "In this demonstration, it indicates an active simulated PRO credential. No real identity verification takes place, and a badge does not guarantee conduct or safety.",
    },
    {
      question: "How do I contact a profile?",
      answer:
        "Use Chat after signing in and completing the DEMO V.A.I. step. Phone, email and messaging-app handles are blocked by the demonstration’s contact filter.",
    },
    {
      question: "Can I write a review on Avictria?",
      answer:
        "No. The displayed TruRevu entries are synthetic read-only examples. The real review source and cross-platform visibility remain unconnected.",
    },
  ];
  const items = catalog.faqs?.length ? catalog.faqs : defaults;
  return (
    <div className="faq">
      {items
        .filter((f) => !String(f.answer).includes("[COPY PENDING]"))
        .map((f, i) => (
          <details key={i}>
            <summary>{f.question}</summary>
            <p>{f.answer}</p>
          </details>
        ))}
    </div>
  );
}
function Newsletter() {
  const [message, setMessage] = useState(""),
    [error, setError] = useState("");
  return (
    <div className="newsletter panel">
      <p className="eyebrow">KEEP IN TOUCH</p>
      <h2>
        Directory updates,
        <br />
        on your terms.
      </h2>
      <p>
        Try the newsletter flow. Your entry is saved locally; no email is sent.
      </p>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          try {
            await api("/newsletter", {
              email: new FormData(e.currentTarget).get("email"),
            });
            setMessage(
              "Saved to the local DEMO newsletter list. No email was sent.",
            );
          } catch (e) {
            setError(e.message);
          }
        }}
      >
        <label>
          Email
          <input
            required
            name="email"
            type="email"
            placeholder="you@example.test"
          />
        </label>
        <button className="button" type="submit">
          Save subscription ↗
        </button>
      </form>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Search({ catalog, initialCity, category, title, country, state }) {
  const initial = Object.fromEntries(query);
  if (initialCity) initial.city = initialCity;
  if (category) initial.category = category;
  if (country) initial.country = country;
  if (state) initial.state = state;
  const [filters, setFilters] = useState({
      ...initial,
      verified:
        initial.verified ?? String(catalog.config?.verifiedDefault ?? true),
    }),
    [result, setResult] = useState(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const search = async (values, page = 1) => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams(
      Object.entries({ ...values, page }).filter(
        ([, v]) => v !== "" && v != null,
      ),
    );
    try {
      setResult(await api("/search?" + params));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    search(filters, Number(initial.page) || 1);
  }, []);
  const field = (name, label, options) => (
    <label>
      {label}
      <select
        aria-label={label}
        name={name}
        value={filters[name] || ""}
        onChange={(e) => setFilters({ ...filters, [name]: e.target.value })}
      >
        <option value="">All</option>
        {options.map((o) => (
          <option key={o.value ?? o} value={o.value ?? o}>
            {o.label ?? o}
          </option>
        ))}
      </select>
    </label>
  );
  const check = (name, label) => (
    <label className="check">
      <input
        type="checkbox"
        name={name}
        checked={filters[name] === "true"}
        onChange={(e) =>
          setFilters({
            ...filters,
            [name]: e.target.checked ? "true" : "false",
          })
        }
      />
      {label}
    </label>
  );
  return (
    <section className="section">
      <p className="eyebrow">THE AVICTRIA DIRECTORY</p>
      <h1 className="page-title">{title || "Find your connection."}</h1>
      {initialCity && (
        <p>
          <a className="text-link" href={window.location.pathname + "/guide"}>
            Read the city guide ↗
          </a>
        </p>
      )}
      <div className="search-layout">
        <aside className="filters panel">
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              search(filters);
            }}
          >
            <div className="row between">
              <h3>Refine your search</h3>
              <button
                className="text-link plain"
                type="button"
                onClick={() => {
                  setFilters({ verified: "true" });
                  search({ verified: "true" });
                }}
              >
                Reset
              </button>
            </div>
            {field(
              "city",
              "Location",
              catalog.cities.map((c) => ({ value: c.id, label: cityName(c) })),
            )}
            {field("gender", "Gender", [
              "Female",
              "Male",
              "Trans",
              "Non-binary",
            ])}
            <div className="two-col compact">
              <label>
                Minimum rate
                <input
                  name="minRate"
                  type="number"
                  min="0"
                  value={filters.minRate || ""}
                  onChange={(e) =>
                    setFilters({ ...filters, minRate: e.target.value })
                  }
                />
              </label>
              <label>
                Maximum rate
                <input
                  name="maxRate"
                  type="number"
                  min="0"
                  value={filters.maxRate || ""}
                  onChange={(e) =>
                    setFilters({ ...filters, maxRate: e.target.value })
                  }
                />
              </label>
            </div>
            {field("catersTo", "Caters to", [
              "Men",
              "Women",
              "Couples",
              "Everyone",
            ])}
            {field(
              "category",
              "Category",
              catalog.categories.map((c) => ({
                value: categoryId(c),
                label: categoryName(c),
              })),
            )}
            <label>
              Ethnicity (optional attribute)
              <input
                name="ethnicity"
                value={filters.ethnicity || ""}
                onChange={(e) =>
                  setFilters({ ...filters, ethnicity: e.target.value })
                }
              />
            </label>
            {check("verified", "Active V.A.I. only")}
            {check("hasReviews", "Has TruRevu history")}
            <label>
              Minimum TruRevu score
              <input
                name="minScore"
                type="number"
                min="0"
                max="5"
                step="0.1"
                value={filters.minScore || ""}
                onChange={(e) =>
                  setFilters({ ...filters, minScore: e.target.value })
                }
              />
            </label>
            {check("available", "Available now")}
            {check("touring", "Touring")}
            <label>
              Touring on date
              <input
                name="tourDate"
                type="date"
                value={filters.tourDate || ""}
                onChange={(e) =>
                  setFilters({
                    ...filters,
                    tourDate: e.target.value,
                    touring: e.target.value ? "true" : "false",
                  })
                }
              />
            </label>
            {check("booking", "Books through VAIRIFY")}
            <button className="button" type="submit">
              Show profiles ↗
            </button>
          </form>
        </aside>
        <div>
          <div className="row between results-summary">
            <p aria-live="polite">
              {loading
                ? "Searching…"
                : `${result?.total || 0} synthetic profiles`}
            </p>
            <span className="muted small">
              Sponsored · Available now · Recent activity
            </span>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {result &&
            !loading &&
            (result.profiles.length ? (
              <Cards items={result.profiles} cityId={filters.city} />
            ) : (
              <div className="panel empty">
                <h3>No matching profiles</h3>
                <p>Try another city or relax a filter.</p>
              </div>
            ))}
          {result && (
            <nav className="pagination" aria-label="Result pages">
              <button
                className="button secondary"
                disabled={result.page <= 1 || loading}
                onClick={() => search(filters, result.page - 1)}
              >
                ← Previous
              </button>
              <span>
                Page {result.page} of {result.pages || 1}
              </span>
              <button
                className="button secondary"
                disabled={result.page >= (result.pages || 1) || loading}
                onClick={() => search(filters, result.page + 1)}
              >
                Next →
              </button>
            </nav>
          )}
        </div>
      </div>
    </section>
  );
}

function Profile({ slug, user }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [report, setReport] = useState(false),
    [notice, setNotice] = useState("");
  useEffect(() => {
    api("/profile/" + encodeURIComponent(slug))
      .then((d) => {
        setData(d);
        api("/metrics", {
          profileId: d.profile.id,
          cityId: d.profile.cityId,
          kind: "impression",
        }).catch(() => {});
      })
      .catch((e) => setError(e.message));
  }, [slug]);
  if (error)
    return (
      <div className="panel error" role="alert">
        {error}
      </div>
    );
  if (!data)
    return (
      <p className="section" role="status">
        Loading profile…
      </p>
    );
  const p = data.profile;
  return (
    <section className="section">
      <a className="text-link" href={"/search?city=" + p.cityId}>
        ← Back to directory
      </a>
      <div className="profile-layout">
        <div>
          <div
            className="profile-hero-placeholder portrait"
            style={{ "--portrait-hue": p.hue || 160 }}
          >
            <span className="sample">SYNTHETIC DEMO · IMAGE PLACEHOLDER</span>
            <span className="initials">
              {(p.name || "Demo").replace(/DEMO\s*/gi, "").slice(0, 2)}
            </span>
          </div>
          <div className="gallery-placeholders" aria-label="Moderated gallery">
            {p.gallery?.length ? (
              p.gallery.map((g, i) => (
                <img
                  src={g.dataUrl || g.url}
                  key={i}
                  alt={g.caption || "Moderated synthetic gallery image"}
                />
              ))
            ) : (
              <>
                <span>Gallery 01</span>
                <span>Gallery 02</span>
                <span>Gallery 03</span>
              </>
            )}
          </div>
          <div className="panel">
            <p className="eyebrow">ABOUT</p>
            <h2>{p.title || "A considered connection."}</h2>
            <p>
              {p.bio ||
                "Synthetic profile created for testing. This is not a real advertiser."}
            </p>
            <dl className="attributes">
              {Object.entries(p.attributes || {}).map(([k, v]) => (
                <div key={k}>
                  <dt>{titleCase(k)}</dt>
                  <dd>{String(v)}</dd>
                </div>
              ))}
              <div>
                <dt>Categories</dt>
                <dd>{(p.categories || []).join(", ")}</dd>
              </div>
              <div>
                <dt>Meetings</dt>
                <dd>
                  {[p.incall ? "Incall" : "", p.outcall ? "Outcall" : ""]
                    .filter(Boolean)
                    .join(" / ") || "Not listed"}
                </dd>
              </div>
              <div>
                <dt>Rates</dt>
                <dd>
                  {p.rate != null
                    ? `${p.rate} DEMO units / hour`
                    : "Visible to active V.A.I. members only"}
                </dd>
              </div>
            </dl>
          </div>
          <div className="panel">
            <div className="row between">
              <h2>TruRevu</h2>
              <span className="badge">DEMO SOURCE</span>
            </div>
            <p className="muted">
              Read-only synthetic examples. Reviews originate from qualifying
              VAI-CHECK encounters; reviews cannot be written here.
            </p>
            {p.reviewsHidden || p.reviewsVisible === false ? (
              <p>History is visible to active V.A.I. members.</p>
            ) : (
              <>
                <p className="large-rating">
                  {p.score != null
                    ? `★ ${Number(p.score).toFixed(1)}`
                    : "No visible history"}{" "}
                  <small>{p.reviewCount || 0} reviews</small>
                </p>
                {(p.reviews || []).map((r, i) => (
                  <article className="review" key={i}>
                    <div className="row between">
                      <strong>{r.reviewerVai || r.vai || "DEMO V.A.I."}</strong>
                      <span>★ {r.score || r.overall || "—"}</span>
                    </div>
                    <p>{r.comment || r.text}</p>
                    {(r.ratings || r.criteria) && (
                      <div className="review-criteria">
                        {Object.entries(r.ratings || r.criteria).map(
                          ([k, v]) => (
                            <span key={k}>
                              {titleCase(k)} · {v}/5
                            </span>
                          ),
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </>
            )}
          </div>
          <div className="panel">
            <h2>From elsewhere</h2>
            <p className="muted">
              External links are separate from TruRevu and never change its
              score.
            </p>
            {(p.externalReviews || []).length ? (
              p.externalReviews.map((r, i) => (
                <p key={i}>
                  <a href={r.url} rel="noreferrer noopener" target="_blank">
                    {r.caption || "External review"} ↗
                  </a>
                </p>
              ))
            ) : (
              <p>No external review links listed.</p>
            )}
          </div>
        </div>
        <aside className="profile-sidebar">
          <div className="panel sticky">
            <p className="eyebrow">INDEPENDENT PROFILE · DEMO</p>
            <h1>{p.name}</h1>
            <p className="muted">
              {p.city}, {p.country}
              {(Array.isArray(p.touring) ? p.touring.length > 0 : p.touring)
                ? " · Touring"
                : ""}
            </p>
            <div className="stack">
              <Badge profile={p} />
              <code>{p.platformVai || "No active platform credential"}</code>
              <p className={p.available ? "status-on" : "muted"}>
                {p.available
                  ? "● Available now"
                  : "Availability by conversation"}
              </p>
              <a
                className="button"
                href={
                  user
                    ? "/chat?to=" + encodeURIComponent(p.userId || p.id)
                    : "/account"
                }
              >
                Start a private chat ↗
              </a>
              {p.bookingLinked && (
                <span className="button secondary">
                  <BookOnVairify url={p.bookingUrl} />
                </span>
              )}
              <p className="small muted">
                {p.bookingLinked
                  ? "Booking opens VAIRIFY. It is not performed by Avictria."
                  : "Contact stays in Avictria Chat."}{" "}
                DEMO verification does not verify identity or guarantee conduct.
              </p>
              <button
                className="plain text-link"
                onClick={() => setReport(!report)}
              >
                Report this profile
              </button>
              <a className="text-link small" href="/report-trafficking">
                Report trafficking
              </a>
              {report && (
                <form
                  className="stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await api("/reports", {
                        type: "abuse",
                        targetUserId: p.userId || p.id,
                        details: new FormData(e.currentTarget).get("details"),
                      });
                      setNotice(
                        "Report saved to the local DEMO moderation queue.",
                      );
                      setReport(false);
                    } catch (e) {
                      setNotice(e.message);
                    }
                  }}
                >
                  <label>
                    Report details
                    <textarea name="details" required minLength="10" />
                  </label>
                  <button className="button">Submit report</button>
                </form>
              )}
              {notice && (
                <p role="status" className="notice">
                  {notice}
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>
      {data.related?.length > 0 && (
        <div className="section">
          <h2>Also in {p.city}</h2>
          <Cards items={data.related} />
        </div>
      )}
    </section>
  );
}

function Locations({ catalog }) {
  const countries = [...new Set(catalog.cities.map((c) => c.country))];
  return (
    <section className="section">
      <p className="eyebrow">A PLACE TO BEGIN</p>
      <h1 className="page-title">Browse locations.</h1>
      {countries.map((country) => (
        <div className="panel" key={country}>
          <h2>
            <a
              href={
                "/escorts/" +
                (catalog.cities.find((c) => c.country === country)
                  ?.countrySlug || country.toLowerCase().replaceAll(" ", "-"))
              }
            >
              {country} ↗
            </a>
          </h2>
          <div className="city-links">
            {catalog.cities
              .filter((c) => c.country === country)
              .map((c) => (
                <a key={c.id} href={linkToCity(c)}>
                  <span>{cityName(c)}</span>
                  <small>{c.state}</small>
                  <span>↗</span>
                </a>
              ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function ContactPage({ kind }) {
  const [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const trafficking = kind === "trafficking",
    partner = kind === "partnership";
  return (
    <section className="section narrow">
      <p className="eyebrow">
        {trafficking
          ? "PRIORITY REPORT"
          : partner
            ? "BUSINESS PARTNERSHIPS"
            : "HELP & SUPPORT"}
      </p>
      <h1 className="page-title">
        {trafficking
          ? "Report trafficking."
          : partner
            ? "Let’s talk."
            : "How can we help?"}
      </h1>
      {trafficking && (
        <div className="notice">
          <strong>National Human Trafficking Hotline</strong>
          <p>
            <a href="tel:18883737888">1-888-373-7888</a>
          </p>
          <p>
            This local DEMO form saves a priority admin item. It does not
            contact the hotline, emergency services or a live moderation team.
          </p>
        </div>
      )}
      <form
        className="panel stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          const f = Object.fromEntries(new FormData(e.currentTarget));
          try {
            await api(
              trafficking ? "/reports" : partner ? "/partnerships" : "/support",
              trafficking ? { type: "trafficking", details: f.message } : f,
            );
            setMessage(
              trafficking
                ? "Priority report saved. It is available in the local admin queue."
                : "Your enquiry was saved to the local DEMO queue. No email was sent.",
            );
            e.target.reset();
          } catch (e) {
            setError(e.message);
          }
        }}
      >
        {partner && (
          <label>
            Your name
            <input name="name" required maxLength="100" />
          </label>
        )}
        {!trafficking && (
          <label>
            Email
            <input name="email" type="email" required />
          </label>
        )}
        <label>
          {trafficking ? "What would you like to report?" : "Your message"}
          <textarea
            name="message"
            rows="6"
            required
            minLength="10"
            maxLength="4000"
          />
        </label>
        <button className="button">
          {trafficking ? "Submit priority report" : "Save enquiry"} ↗
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
      </form>
    </section>
  );
}

function CMSPage({ catalog, slug, listType }) {
  const cms = Array.isArray(catalog.cms)
    ? catalog.cms
    : Object.values(catalog.cms || {});
  const visible = cms.filter(
    (p) =>
      p.published !== false &&
      !String(p.body || p.content || "").includes("[COPY PENDING]"),
  );
  if (listType)
    return (
      <section className="section">
        <p className="eyebrow">THE READING ROOM</p>
        <h1 className="page-title">
          {listType === "glossary" ? "A shared vocabulary." : "Notes & guides."}
        </h1>
        <div className="three-col">
          {visible
            .filter((p) =>
              listType === "glossary"
                ? p.type === "glossary"
                : p.type === "blog" || p.type === "guide",
            )
            .map((p) => (
              <a
                className="panel"
                href={
                  (p.type === "glossary" ? "/glossary/" : "/blog/") + p.slug
                }
                key={p.slug}
              >
                <span className="eyebrow">{p.type || "GUIDE"} · DEMO COPY</span>
                <h2>{p.title}</h2>
                <span className="text-link">Read more ↗</span>
              </a>
            ))}
        </div>
      </section>
    );
  const p = visible.find((p) => p.slug === slug);
  if (!p)
    return (
      <section className="section narrow">
        <p className="eyebrow">COPY PENDING</p>
        <h1 className="page-title">{titleCase(slug)}</h1>
        <p className="lead">
          This page is reserved for approved Avictria content.
        </p>
        <p className="muted">
          Production content has not been supplied. It is excluded from public
          release. This private demonstration does not establish legal terms or
          a live service.
        </p>
        <a className="text-link" href="/support">
          Contact support ↗
        </a>
      </section>
    );
  return (
    <article className="section narrow prose">
      <p className="eyebrow">AVICTRIA · DEMO EDITORIAL</p>
      <h1 className="page-title">{p.title}</h1>
      {String(p.body || p.content || "")
        .split("\n")
        .filter(Boolean)
        .map((line, i) => (
          <p key={i}>{line}</p>
        ))}
    </article>
  );
}
function Advertise({ catalog }) {
  return (
    <section className="section">
      <p className="eyebrow">FOR INDEPENDENT PROVIDERS</p>
      <h1 className="page-title">
        Your profile.
        <br />
        Your presence.
      </h1>
      <div className="two-col">
        <div className="panel">
          <h2>City sponsorship</h2>
          <p>
            Choose where your approved profile appears. Manage placements and
            renewal from your dashboard.
          </p>
          <p className="notice">
            DEMO wallet and placements only. Rates, credit value, term and
            reminder lead time are configurable test values. No payment
            processor is connected.
          </p>
          <a className="button" href="/dashboard">
            Open advertising dashboard ↗
          </a>
        </div>
        <div className="panel">
          <h2>Business partnerships</h2>
          <p>
            Partnership enquiries go to the admin lead queue. Businesses cannot
            control an independent provider’s listing.
          </p>
          <a className="button secondary" href="/partnerships">
            Send an enquiry ↗
          </a>
        </div>
      </div>
    </section>
  );
}

export default function App() {
  const [catalog, setCatalog] = useState(null),
    [user, setUser] = useState(null),
    [error, setError] = useState("");
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!user) {
      setUnread(0);
      return;
    }
    api("/chat/threads")
      .then((d) => setUnread(d.unread || 0))
      .catch(() => setUnread(0));
  }, [user]);
  const [dark, setDark] = useState(
    () => localStorage.getItem("avictria-theme") === "dark",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("avictria-theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    api("/bootstrap")
      .then((d) => {
        setCatalog({
          ...d,
          cities: d.cities || [],
          categories: d.categories || [],
        });
        setUser(d.session);
      })
      .catch((e) => setError(e.message));
    const title =
      route === "/"
        ? "Avictria · Directory demonstration"
        : titleCase(route.split("/").filter(Boolean).at(-1)) +
          " · Avictria DEMO";
    document.title = title;
    let canonical = document.querySelector("link[rel=canonical]");
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.append(canonical);
    }
    canonical.href = window.location.origin + window.location.pathname;
    document.querySelector("meta[name=description]").content =
      route === "/"
        ? "Avictria private directory demonstration. Synthetic profiles and simulated integrations."
        : title +
          " · Private synthetic demonstration; no live identity checks or payments.";
  }, []);
  const onSession = async (u) => {
    if (u !== undefined) setUser(u);
    else {
      const s = await api("/session");
      setUser(s.user);
    }
  };
  let page;
  const props = { user, onSession, catalog };
  if (catalog) {
    if (route === "/") page = <Home catalog={catalog} />;
    else if (route === "/search") page = <Search catalog={catalog} />;
    else if (route.startsWith("/category/") || route.startsWith("/categories/"))
      page = (
        <Search
          catalog={catalog}
          category={route.split("/")[2]}
          title={titleCase(route.split("/")[2]) + " profiles"}
        />
      );
    else if (route.startsWith("/profile/"))
      page = <Profile slug={route.split("/")[2]} user={user} />;
    else if (route === "/locations") page = <Locations catalog={catalog} />;
    else if (route.startsWith("/escorts/")) {
      const parts = route.split("/").filter(Boolean),
        city = catalog.cities.find(
          (c) => linkToCity(c) === route.replace(/\/guide$/, ""),
        );
      page =
        parts.at(-1) === "guide" ? (
          <CMSPage
            catalog={catalog}
            slug={
              city
                ? `${city.slug || cityName(city).toLowerCase().replaceAll(" ", "-")}-guide`
                : parts.at(-2) + "-guide"
            }
          />
        ) : (
          <Search
            catalog={catalog}
            initialCity={city?.id}
            country={city ? undefined : parts[1]}
            state={city ? undefined : parts[2]}
            title={
              city
                ? cityName(city) + " profiles"
                : titleCase(parts.at(-1)) + " directory"
            }
          />
        );
    } else if (route === "/account") page = <AccountPage {...props} />;
    else if (route === "/dashboard") page = <DashboardPage {...props} />;
    else if (route === "/chat") page = <ChatPage {...props} />;
    else if (route === "/admin") page = <AdminPage {...props} />;
    else if (route === "/advertise") page = <Advertise catalog={catalog} />;
    else if (route === "/report-trafficking")
      page = <ContactPage kind="trafficking" />;
    else if (route === "/partnerships")
      page = <ContactPage kind="partnership" />;
    else if (route === "/support") page = <ContactPage kind="support" />;
    else if (route === "/faq")
      page = (
        <section className="section narrow">
          <h1 className="page-title">Questions, answered.</h1>
          <FAQ catalog={catalog} />
        </section>
      );
    else if (route === "/blog" || route === "/guides")
      page = <CMSPage catalog={catalog} listType="blog" />;
    else if (route === "/glossary")
      page = <CMSPage catalog={catalog} listType="glossary" />;
    else if (route === "/about")
      page = (
        <section className="section narrow">
          <p className="eyebrow">ABOUT THE PROJECT</p>
          <h1 className="page-title">
            A place for
            <br />
            considered connections.
          </h1>
          <p className="lead">
            Avictria is an independent directory being built with identity,
            encounter-backed reviews and private conversation in mind.
          </p>
          <p>
            This functional demonstration uses synthetic profiles and accounts.
            ChainPass identity verification, payments and the live VAIRIFY
            TruRevu source are unconnected. Its visual identity and copy are
            neutral placeholders pending Brian’s materials.
          </p>
          <p>
            Only an active simulated PRO V.A.I. enables participation. Browsing
            is open, while rates and visitor review visibility follow each
            profile’s preferences.
          </p>
        </section>
      );
    else if (
      ["/terms", "/privacy", "/advertiser-terms", "/legal-notices"].includes(
        route,
      ) ||
      route.startsWith("/blog/") ||
      route.startsWith("/glossary/")
    )
      page = <CMSPage catalog={catalog} slug={route.split("/").at(-1)} />;
    else
      page = (
        <section className="section narrow">
          <h1 className="page-title">Page not found.</h1>
          <a className="button" href="/">
            Return home ↗
          </a>
        </section>
      );
  }
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <div className="demo-ribbon">
        PRIVATE DEMONSTRATION{" "}
        <span>
          · Synthetic profiles · Simulated verification · No real payments
        </span>
      </div>
      <header className="header">
        <a className="wordmark" href="/" aria-label="Avictria home">
          avictria<span>DIRECTORY</span>
        </a>
        <nav aria-label="Main navigation">
          <a href="/search">Explore</a>
          <a href="/locations">Locations</a>
          <a href="/blog">Guides</a>
          <a href="/advertise">Advertise</a>
        </nav>
        <div className="header-actions">
          <button
            className="theme-toggle"
            aria-label={dark ? "Use light mode" : "Use dark mode"}
            onClick={() => setDark(!dark)}
          >
            {dark ? "☀" : "◐"}
          </button>
          {user && (
            <a className="chat-nav" href="/chat">
              Chat
              {unread > 0 && (
                <span
                  className="unread-count"
                  aria-label={unread + " unread messages"}
                >
                  {unread}
                </span>
              )}
            </a>
          )}
          <a
            className="button secondary compact-button"
            href={user ? "/dashboard" : "/account"}
          >
            {user ? "My dashboard" : "Sign in / Join"}
          </a>
        </div>
      </header>
      <main id="content">
        {error ? (
          <div className="section error" role="alert">
            {error}
            <p>Start the local application services, then reload.</p>
          </div>
        ) : catalog ? (
          page
        ) : (
          <p className="section" role="status">
            Opening the Avictria demonstration…
          </p>
        )}
      </main>
      <footer className="footer">
        <div className="footer-top">
          <a className="wordmark" href="/">
            avictria<span>DIRECTORY</span>
          </a>
          <p>
            Identity. Conversation. Clarity.
            <br />
            <small>Neutral design and copy placeholders.</small>
          </p>
        </div>
        <div className="footer-links">
          <div>
            <h3>Explore</h3>
            <a href="/search">All profiles</a>
            <a href="/locations">Locations</a>
            <a href="/glossary">Glossary</a>
            <a href="/blog">Guides</a>
          </div>
          <div>
            <h3>Avictria</h3>
            <a href="/about">About</a>
            <a href="/advertise">Advertise</a>
            <a href="/partnerships">Partnerships</a>
            <a href="/faq">FAQ</a>
          </div>
          <div>
            <h3>Support</h3>
            <a href="/support">Help & support</a>
            <a href="/report-trafficking">Report trafficking</a>
            <a href="/terms">Terms · copy pending</a>
            <a href="/privacy">Privacy · copy pending</a>
            <a href="/advertiser-terms">Advertiser Terms · copy pending</a>
            <a href="/legal-notices">Legal notices · copy pending</a>
          </div>
          <div>
            <h3>Demo access</h3>
            <a href="/account">Provider / client accounts</a>
            <a href="/dashboard">Dashboard</a>
            <a href="/admin">Admin console</a>
            <span className="muted small">Social accounts pending.</span>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Avictria · Private DEMO</span>
          <span>
            18+ synthetic directory · No live identity checks or booking
            guarantees.
          </span>
        </div>
      </footer>
    </>
  );
}

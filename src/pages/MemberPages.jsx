import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import {
  ChainPassBox,
  VaiBadge,
} from "../../packages/vai-platform-kit/chainpass/components.jsx";

const date = (value) => (value ? new Date(value).toLocaleString() : "—");
const nameOf = (value) =>
  typeof value === "object" ? value.name || value.title || value.id : value;
const optionId = (value) => (typeof value === "object" ? value.id : value);

function Feedback({ error, message }) {
  return (
    <>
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
    </>
  );
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const run = async (action, success) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await action();
      if (success)
        setMessage(typeof success === "function" ? success(result) : success);
      return result;
    } catch (e) {
      setError(e.message || "The request could not be completed.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, message, run, setError, setMessage };
}

function Identity({ user }) {
  return (
    <div className="row">
      <span className="badge">DEMO account</span>
      <VaiBadge identity={user} requiredLevel="PRO" />
      {!user?.platformVai && <span className="muted">V.A.I. not attached</span>}
    </div>
  );
}

function SignInRequired() {
  return (
    <section className="member-page panel stack">
      <h1>Sign in to continue</h1>
      <p>
        Your account keeps conversations and advertising separate from public
        browsing.
      </p>
      <a className="button" href="/account">
        Open account
      </a>
    </section>
  );
}

export function AccountPage({ user, onSession }) {
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("client");
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [challenge, setChallenge] = useState(null);
  const action = useAction();

  useEffect(() => {
    setChallenge(null);
  }, [user?.id]);
  const attach = async (code) => {
    await action.run(async () => {
      const result = await api("/api/vai/attach", { code });
      setChallenge(null);
      onSession(result.user);
      return result;
    }, "DEMO platform assertion attached. No real identity check occurred.");
  };
  const submit = (event) => {
    event.preventDefault();
    action.run(
      async () => {
        const result = await api(
          `/api/auth/${signup ? "register" : "login"}`,
          signup
            ? {
                email,
                password,
                role,
                acceptTerms: terms,
                acceptPrivacy: privacy,
              }
            : { email, password },
        );
        setPassword("");
        onSession(result.user);
        return result;
      },
      signup
        ? "DEMO account created. Complete the separate V.A.I. demonstration below."
        : "Signed in to the local DEMO.",
    );
  };

  return (
    <div className="member-page stack">
      <header>
        <p className="eyebrow">Your Avictria account</p>
        <h1>{user ? "Account & V.A.I." : "A private place to begin"}</h1>
        <p className="muted">
          Local DEMO only. Use synthetic details; real ChainPass verification is
          not connected.
        </p>
      </header>
      <Feedback {...action} />
      {user ? (
        <div className="two-col">
          <section className="panel stack">
            <h2>Your account</h2>
            <Identity user={user} />
            <p>{user.email}</p>
            <p className="muted">
              {user.role === "provider"
                ? "Provider"
                : user.role === "admin"
                  ? "Administrator"
                  : "Client"}{" "}
              account
            </p>
            <dl>
              <dt>Originating platform</dt>
              <dd>
                {user.originating
                  ? "Avictria (DEMO)"
                  : "Not Avictria / not attached"}
              </dd>
              <dt>Prior platform numbers</dt>
              <dd>
                {user.maskedPrior?.length
                  ? user.maskedPrior.join(", ")
                  : "None returned"}
              </dd>
              <dt>Assertion expires</dt>
              <dd>{date(user.activeUntil)}</dd>
            </dl>
            <div className="row">
              <a
                className="button"
                href={user.role === "admin" ? "/admin" : "/dashboard"}
              >
                Open {user.role === "admin" ? "admin" : "dashboard"}
              </a>
              <button
                className="button secondary"
                disabled={action.busy}
                onClick={() =>
                  action.run(async () => {
                    await api("/api/auth/logout", {});
                    onSession(null);
                  }, "Signed out.")
                }
              >
                Sign out
              </button>
            </div>
          </section>
          <section className="panel stack">
            <h2>Connect V.A.I. · DEMO</h2>
            <p>
              The root number is entered only inside the separate ChainPass DEMO
              box. Avictria receives an opaque one-time code and its own
              platform number.
            </p>
            <p className="muted">
              A DEMO badge demonstrates access gates. It does not verify
              identity, adulthood, screening or a signature.
            </p>
            {challenge ? (
              <ChainPassBox configuration={challenge} onCode={attach} />
            ) : (
              <button
                className="button"
                disabled={action.busy}
                onClick={() =>
                  action.run(async () => {
                    const result = await api("/api/vai/challenge");
                    setChallenge(result);
                  })
                }
              >
                {user.activeVai
                  ? "Open DEMO sign-in box again"
                  : "Get my V.A.I. · DEMO"}
              </button>
            )}
            <p className="muted">
              Real ChainPass sign-in remains BLOCKED until the production
              integration is configured.
            </p>
          </section>
        </div>
      ) : (
        <div className="two-col">
          <section className="panel stack">
            <div className="row">
              <button
                className={`button ${signup ? "secondary" : ""}`}
                onClick={() => setSignup(false)}
              >
                Sign in
              </button>
              <button
                className={`button ${signup ? "" : "secondary"}`}
                onClick={() => setSignup(true)}
              >
                Create account
              </button>
            </div>
            <form className="stack" onSubmit={submit}>
              {signup && (
                <label className="field">
                  Account type
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  >
                    <option value="client">Client</option>
                    <option value="provider">Provider</option>
                  </select>
                </label>
              )}
              <label className="field">
                Email
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="field">
                Password
                <input
                  type="password"
                  minLength={signup ? 10 : 1}
                  autoComplete={signup ? "new-password" : "current-password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {signup && (
                <>
                  <label className="row">
                    <input
                      type="checkbox"
                      required
                      checked={terms}
                      onChange={(e) => setTerms(e.target.checked)}
                    />
                    I accept the <a href="/terms">Terms</a>.
                  </label>
                  <label className="row">
                    <input
                      type="checkbox"
                      required
                      checked={privacy}
                      onChange={(e) => setPrivacy(e.target.checked)}
                    />
                    I accept the <a href="/privacy">Privacy Policy</a>.
                  </label>
                </>
              )}
              <button className="button" disabled={action.busy}>
                {action.busy
                  ? "Please wait…"
                  : signup
                    ? "Create DEMO account"
                    : "Sign in"}
              </button>
            </form>
          </section>
          <aside className="panel stack">
            <h2>Explore with a DEMO account</h2>
            <p>
              All preloaded people and histories are synthetic. All accounts use
              the password <code>DemoPass123!</code>.
            </p>
            <div className="stack">
              {["provider", "client", "admin", "outsider", "lapsed"].map(
                (identity) => (
                  <button
                    key={identity}
                    className="button secondary"
                    onClick={() => {
                      setSignup(false);
                      setEmail(`${identity}@demo.test`);
                      setPassword("DemoPass123!");
                    }}
                  >
                    {identity}@demo.test
                  </button>
                ),
              )}
            </div>
            <p className="muted">
              No payments, real identity checks or messages to real people are
              made.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}

function CityChoices({ cities, selected, onChange, legend = "Cities" }) {
  return (
    <fieldset className="stack">
      <legend>{legend}</legend>
      <div className="grid">
        {cities.map((city) => (
          <label className="row" key={city.id}>
            <input
              type="checkbox"
              checked={selected.includes(city.id)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...selected, city.id]
                    : selected.filter((id) => id !== city.id),
                )
              }
            />
            {city.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PlacementRow({ placement, cities, renew }) {
  const [selected, setSelected] = useState(
    placement.nextCityIds || placement.cityIds || [],
  );
  const cityNames = (ids) =>
    (ids || [])
      .map((id) => cities.find((city) => city.id === id)?.name || id)
      .join(", ");
  const nextTerms = (placement.terms || []).filter(
    (term) => Date.parse(term.startsAt) > Date.now(),
  );
  return (
    <div className="card stack">
      <div className="row">
        <strong>Placement {placement.id}</strong>
        <span className="badge">DEMO sponsored</span>
      </div>
      <p>Paid-through time: {date(placement.expiresAt)}</p>
      <p>
        Current paid cities: {cityNames(placement.cityIds) || "No active term"}
      </p>
      {nextTerms.length > 0 && (
        <div>
          <strong>Reserved coverage</strong>
          <ul>
            {nextTerms.map((term) => (
              <li key={term.id}>
                {date(term.startsAt)} – {date(term.endsAt)}:{" "}
                {cityNames(term.cityIds)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <CityChoices
        cities={cities}
        selected={selected}
        onChange={setSelected}
        legend="Cities for this renewal"
      />
      <button
        className="button secondary"
        disabled={!selected.length}
        onClick={() => renew(placement.id, selected)}
      >
        Renew full DEMO term
      </button>
      <p className="muted">
        Renewal adds a full term after your paid-through time. Earlier paid time
        and city coverage are retained.
      </p>
    </div>
  );
}

function ProfileEditor({ profile, catalog, save, busy }) {
  const [draft, setDraft] = useState(() => ({
    name: "",
    title: "",
    bio: "",
    cityId: catalog.cities?.[0]?.id || "",
    gender: "Female",
    rate: 0,
    categories: [],
    catersTo: [],
    ethnicity: "",
    attributes: {},
    touring: [],
    externalReviews: [],
    available: false,
    hideRates: false,
    showReviewsToVisitors: false,
    requireHistory: false,
    minClientScore: 0,
    incall: true,
    outcall: false,
    bookingLinked: false,
    ...profile,
  }));
  const [gallery, setGallery] = useState([]);
  const [photoError, setPhotoError] = useState("");
  const set = (field, value) => setDraft((d) => ({ ...d, [field]: value }));
  const upload = async (event) => {
    const files = Array.from(event.target.files || []);
    setPhotoError("");
    if (
      files.length > 3 ||
      files.some(
        (file) =>
          !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          file.size > 375000,
      )
    ) {
      setPhotoError(
        "Use at most three JPG, PNG or WebP files under 375 KB each.",
      );
      return;
    }
    try {
      const images = await Promise.all(
        files.slice(0, 3).map(
          (file) =>
            new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve({
                  dataUrl: reader.result,
                  caption: "Provider-uploaded DEMO image",
                });
              reader.onerror = reject;
              reader.readAsDataURL(file);
            }),
        ),
      );
      setGallery(images);
    } catch {
      setPhotoError("The photo could not be read. Try another image.");
    }
  };
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save({
          name: draft.name,
          title: draft.title,
          bio: draft.bio,
          cityId: draft.cityId,
          gender: draft.gender,
          rate: Number(draft.rate),
          categories: draft.categories,
          catersTo: draft.catersTo,
          ethnicity: draft.ethnicity,
          attributes: draft.attributes,
          touring: draft.touring,
          externalReviews: draft.externalReviews,
          available: draft.available,
          hideRates: draft.hideRates,
          showReviewsToVisitors: draft.showReviewsToVisitors,
          requireHistory: draft.requireHistory,
          minClientScore: Number(draft.minClientScore),
          incall: draft.incall,
          outcall: draft.outcall,
          bookingLinked: draft.bookingLinked,
          ...(gallery.length ? { gallery } : {}),
        });
      }}
    >
      <details>
        <summary>Optional profile details, touring & external reviews</summary>
        <div className="stack">
          <div className="two-col">
            <label className="field">
              Caters to · comma-separated
              <input
                value={draft.catersTo.join(", ")}
                onChange={(e) =>
                  set(
                    "catersTo",
                    e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  )
                }
              />
            </label>
            <label className="field">
              Ethnicity · optional
              <input
                value={draft.ethnicity}
                onChange={(e) => set("ethnicity", e.target.value)}
              />
            </label>
            <label className="field">
              Age
              <input
                type="number"
                min="18"
                max="100"
                value={draft.attributes?.age || ""}
                onChange={(e) => {
                  const attrs = { ...draft.attributes };
                  if (e.target.value === "") delete attrs.age;
                  else attrs.age = Number(e.target.value);
                  set("attributes", attrs);
                }}
              />
            </label>
            <label className="field">
              Height
              <input
                value={draft.attributes?.height || ""}
                onChange={(e) =>
                  set("attributes", {
                    ...draft.attributes,
                    height: e.target.value,
                  })
                }
              />
            </label>
            <label className="field">
              Languages
              <input
                value={
                  Array.isArray(draft.attributes?.languages)
                    ? draft.attributes.languages.join(", ")
                    : draft.attributes?.languages || ""
                }
                onChange={(e) =>
                  set("attributes", {
                    ...draft.attributes,
                    languages: e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
              />
            </label>
          </div>
          <label className="row">
            <input
              type="checkbox"
              checked={draft.bookingLinked}
              onChange={(e) => set("bookingLinked", e.target.checked)}
            />
            Link a DEMO VAIRIFY booking destination
          </label>
          <p className="muted">
            The DEMO flag does not connect a real VAIRIFY account or book a
            meeting.
          </p>
          <h3>Touring dates</h3>
          {draft.touring.map((tour, index) => (
            <div className="card stack" key={index}>
              <div className="two-col">
                <label className="field">
                  Touring city
                  <select
                    value={tour.cityId}
                    onChange={(e) =>
                      set(
                        "touring",
                        draft.touring.map((t, i) =>
                          i === index ? { ...t, cityId: e.target.value } : t,
                        ),
                      )
                    }
                  >
                    {(catalog.cities || []).map((city) => (
                      <option value={city.id} key={city.id}>
                        {city.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  From
                  <input
                    type="date"
                    required
                    value={tour.from}
                    onChange={(e) =>
                      set(
                        "touring",
                        draft.touring.map((t, i) =>
                          i === index ? { ...t, from: e.target.value } : t,
                        ),
                      )
                    }
                  />
                </label>
                <label className="field">
                  To
                  <input
                    type="date"
                    required
                    min={tour.from}
                    value={tour.to}
                    onChange={(e) =>
                      set(
                        "touring",
                        draft.touring.map((t, i) =>
                          i === index ? { ...t, to: e.target.value } : t,
                        ),
                      )
                    }
                  />
                </label>
              </div>
              <button
                type="button"
                className="button secondary"
                onClick={() =>
                  set(
                    "touring",
                    draft.touring.filter((_, i) => i !== index),
                  )
                }
              >
                Remove touring dates
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button secondary"
            onClick={() =>
              set("touring", [
                ...draft.touring,
                { cityId: catalog.cities?.[0]?.id || "", from: "", to: "" },
              ])
            }
          >
            Add touring dates
          </button>
          <h3>From elsewhere</h3>
          <p className="muted">
            External review links are separate from TruRevu and do not affect
            its score.
          </p>
          {draft.externalReviews.map((review, index) => (
            <div className="card stack" key={index}>
              <label className="field">
                HTTPS review link
                <input
                  type="url"
                  pattern="https://.*"
                  required
                  value={review.url}
                  onChange={(e) =>
                    set(
                      "externalReviews",
                      draft.externalReviews.map((r, i) =>
                        i === index ? { ...r, url: e.target.value } : r,
                      ),
                    )
                  }
                />
              </label>
              <label className="field">
                Caption
                <input
                  required
                  maxLength={200}
                  value={review.caption}
                  onChange={(e) =>
                    set(
                      "externalReviews",
                      draft.externalReviews.map((r, i) =>
                        i === index ? { ...r, caption: e.target.value } : r,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="button secondary"
                onClick={() =>
                  set(
                    "externalReviews",
                    draft.externalReviews.filter((_, i) => i !== index),
                  )
                }
              >
                Remove external link
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button secondary"
            onClick={() =>
              set("externalReviews", [
                ...draft.externalReviews,
                { url: "", caption: "" },
              ])
            }
          >
            Add external review link
          </button>
        </div>
      </details>
      <div className="two-col">
        <label className="field">
          Display name
          <input
            required
            maxLength={60}
            value={draft.name}
            onChange={(e) => set("name", e.target.value)}
          />
        </label>
        <label className="field">
          Profile title
          <input
            required
            maxLength={120}
            value={draft.title}
            onChange={(e) => set("title", e.target.value)}
          />
        </label>
      </div>
      <label className="field">
        About
        <textarea
          required
          rows={5}
          maxLength={3000}
          value={draft.bio}
          onChange={(e) => set("bio", e.target.value)}
        />
      </label>
      <div className="two-col">
        <label className="field">
          City
          <select
            value={draft.cityId}
            onChange={(e) => set("cityId", e.target.value)}
          >
            {(catalog.cities || []).map((city) => (
              <option key={city.id} value={city.id}>
                {city.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Gender
          <select
            value={draft.gender}
            onChange={(e) => set("gender", e.target.value)}
          >
            {["Female", "Male", "Trans", "Non-binary"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Rate for time
          <input
            type="number"
            min="0"
            step="1"
            value={draft.rate}
            onChange={(e) => set("rate", e.target.value)}
          />
        </label>
        <label className="field">
          Minimum client TruRevu score
          <input
            type="number"
            min="0"
            max="5"
            step="0.1"
            value={draft.minClientScore}
            onChange={(e) => set("minClientScore", e.target.value)}
          />
        </label>
      </div>
      <fieldset>
        <legend>Categories</legend>
        <div className="row">
          {(catalog.categories || []).map((category) => (
            <label className="row" key={optionId(category)}>
              <input
                type="checkbox"
                checked={draft.categories.includes(optionId(category))}
                onChange={(e) =>
                  set(
                    "categories",
                    e.target.checked
                      ? [...draft.categories, optionId(category)]
                      : draft.categories.filter(
                          (id) => id !== optionId(category),
                        ),
                  )
                }
              />
              {nameOf(category)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid">
        {[
          ["available", "Available Now"],
          ["incall", "Incall"],
          ["outcall", "Outcall"],
          ["hideRates", "Hide rates from visitors without V.A.I."],
          ["showReviewsToVisitors", "Show TruRevu to visitors"],
          [
            "requireHistory",
            "Only clients with TruRevu history may message me",
          ],
        ].map(([field, label]) => (
          <label className="row" key={field}>
            <input
              type="checkbox"
              checked={!!draft[field]}
              onChange={(e) => set(field, e.target.checked)}
            />
            {label}
          </label>
        ))}
      </div>
      <label className="field">
        Gallery photos · moderated
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={upload}
        />
      </label>
      {gallery.length > 0 && (
        <p className="notice">
          {gallery.length} photo(s) ready for moderation.
        </p>
      )}
      {photoError && (
        <p className="error" role="alert">
          {photoError}
        </p>
      )}
      <p className="muted">
        Titles, bios and photos enter moderation. Contact details and explicit
        service language are held. No new content appears publicly before
        approval.
      </p>
      <button className="button" disabled={busy}>
        Submit profile for moderation
      </button>
    </form>
  );
}

export function DashboardPage({ user, catalog = {} }) {
  const [data, setData] = useState(null);
  const [amount, setAmount] = useState("");
  const [selected, setSelected] = useState([]);
  const action = useAction();
  const load = useCallback(async () => {
    const result = await api("/api/dashboard");
    setData(result);
    setAmount((value) => value || String(result.config?.topupMin ?? ""));
  }, []);
  useEffect(() => {
    if (user) action.run(load);
  }, [user?.id]);
  if (!user) return <SignInRequired />;
  const cities = catalog.cities || [];
  const mutate = (path, body, message) =>
    action.run(async () => {
      const result = await api(path, body);
      await load();
      return result;
    }, message);
  return (
    <div className="member-page stack">
      <header>
        <p className="eyebrow">Member workspace · DEMO</p>
        <h1>Your dashboard</h1>
        <Identity user={user} />
      </header>
      <Feedback {...action} />
      {!data ? (
        <p role="status">Loading dashboard…</p>
      ) : (
        <>
          {!user.activeVai && (
            <p className="notice">
              An active PRO V.A.I. is required to list, chat or advertise.{" "}
              <a href="/account">Open the DEMO V.A.I. box</a>.
            </p>
          )}
          {user.role === "provider" ? (
            <>
              <div className="two-col">
                <section className="panel stack">
                  <p className="eyebrow">Test wallet</p>
                  <div className="stat">
                    {data.wallet?.balance ?? 0} <small>DEMO credits</small>
                  </div>
                  <p className="muted">
                    Test processor only. These credits have no monetary value;
                    no real charge is made.
                  </p>
                  <form
                    className="stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      mutate(
                        "/api/wallet/topup",
                        { amount: Number(amount) },
                        "DEMO credits added; no payment was processed.",
                      );
                    }}
                  >
                    <label className="field">
                      Credits to add
                      <input
                        type="number"
                        required
                        min={data.config?.topupMin}
                        max={data.config?.topupMax}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </label>
                    <button
                      className="button"
                      disabled={action.busy || !user.activeVai}
                    >
                      Add DEMO credits
                    </button>
                  </form>
                </section>
                <section className="panel stack">
                  <h2>Sponsor your listing</h2>
                  <p>
                    {data.config?.cityCost ??
                      data.config?.placementCost ??
                      "Configured"}{" "}
                    DEMO credits per city ·{" "}
                    {data.config?.termDays ??
                      data.config?.placementDays ??
                      "configured"}{" "}
                    day term.
                  </p>
                  <CityChoices
                    cities={cities}
                    selected={selected}
                    onChange={setSelected}
                  />
                  <button
                    className="button"
                    disabled={
                      action.busy || !user.activeVai || !selected.length
                    }
                    onClick={() =>
                      mutate(
                        "/api/placements",
                        { cityIds: selected },
                        "DEMO placement saved for the selected cities.",
                      )
                    }
                  >
                    Place DEMO listing
                  </button>
                </section>
              </div>
              <section className="panel stack">
                <h2>Your placements</h2>
                {data.placements?.length ? (
                  data.placements.map((placement) => (
                    <PlacementRow
                      key={placement.id}
                      placement={placement}
                      cities={cities}
                      renew={(id, cityIds) =>
                        mutate(
                          `/api/placements/${id}/renew`,
                          { cityIds },
                          "DEMO placement renewed; remaining time preserved.",
                        )
                      }
                    />
                  ))
                ) : (
                  <p className="muted">No sponsored placements yet.</p>
                )}
              </section>
              <section className="panel stack">
                <h2>Daily impressions & clicks</h2>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Day</th>
                        <th>City</th>
                        <th>Impressions</th>
                        <th>Clicks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.metrics?.length ? (
                        data.metrics.map((metric, i) => (
                          <tr key={`${metric.day}-${metric.cityId}-${i}`}>
                            <td>{metric.day}</td>
                            <td>{metric.city || metric.cityId}</td>
                            <td>{metric.impressions}</td>
                            <td>{metric.clicks}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan="4">
                            No activity recorded yet. Open a listing to record
                            DEMO activity.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel stack">
                <h2>Your profile & privacy</h2>
                <ProfileEditor
                  key={data.myProfile?.id || "new"}
                  profile={data.myProfile}
                  catalog={catalog}
                  busy={action.busy}
                  save={(body) =>
                    mutate(
                      "/api/profile",
                      body,
                      (result) =>
                        `Profile submitted: ${result.status}. ${result.flags?.length ? "Flagged content is held for review." : "Awaiting moderation."}`,
                    )
                  }
                />
              </section>
              <section className="panel stack">
                <h2>Moderation history</h2>
                {data.moderation?.length ? (
                  data.moderation.map((item) => (
                    <div className="card" key={item.id}>
                      <strong>{item.status}</strong>
                      <p>{item.flags?.join(", ") || "Awaiting review"}</p>
                      <p className="muted">
                        {item.note || item.action_note || ""}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="muted">No submitted changes.</p>
                )}
              </section>
            </>
          ) : (
            <section className="panel stack">
              <h2>Your conversations</h2>
              <p>
                Browse listings and start Chat with an active DEMO V.A.I.
                Providers may require a qualifying TruRevu history.
              </p>
              <div className="row">
                <a className="button" href="/search">
                  Browse profiles
                </a>
                <a className="button secondary" href="/chat">
                  Open Chat
                </a>
              </div>
            </section>
          )}
          <section className="panel stack">
            <h2>Renewal reminders</h2>
            {data.reminders?.length ? (
              data.reminders.map((reminder) => (
                <p key={reminder.id}>
                  {reminder.message ||
                    `Placement ${reminder.placementId || reminder.placement_id} expires ${date(reminder.expiresAt || reminder.expires_at)}`}{" "}
                  <span className="muted">
                    {date(reminder.createdAt || reminder.created_at)}
                  </span>
                </p>
              ))
            ) : (
              <p className="muted">
                No reminders due. Reminder lead time is controlled by DEMO
                configuration.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export function ChatPage({ user }) {
  const [threads, setThreads] = useState([]);
  const [selected, setSelected] = useState(null);
  const [conversation, setConversation] = useState(null);
  const [text, setText] = useState("");
  const [coords, setCoords] = useState({ latitude: "", longitude: "" });
  const [preview, setPreview] = useState(null);
  const [consent, setConsent] = useState(false);
  const [report, setReport] = useState("");
  const [unblocked, setUnblocked] = useState(false);
  const action = useAction();
  const loadThreads = useCallback(async () => {
    const result = await api("/api/chat/threads");
    setThreads(result.threads || []);
    return result.threads || [];
  }, []);
  const open = async (id) => {
    const result = await api(`/api/chat/threads/${id}`);
    setConversation(result);
    setSelected(id);
    setPreview(null);
    setConsent(false);
    setUnblocked(false);
    await api(`/api/chat/threads/${id}/read`, {});
    await loadThreads();
  };
  useEffect(() => {
    if (!user?.activeVai) return;
    let cancelled = false;
    action.run(async () => {
      const targetUserId = new URLSearchParams(window.location.search).get(
        "to",
      );
      const list = await loadThreads();
      if (cancelled) return;
      if (targetUserId) {
        const result = await api("/api/chat/threads", { targetUserId });
        if (!cancelled) await open(result.thread.id);
      } else if (list.length) await open(list[0].id);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.activeVai]);
  if (!user) return <SignInRequired />;
  const other = conversation?.other;
  const otherId = other?.id || other?.userId;
  const send = (event) => {
    event.preventDefault();
    action.run(async () => {
      await api(`/api/chat/threads/${selected}/messages`, { text });
      setText("");
      await open(selected);
    }, "Message saved to this DEMO conversation.");
  };
  return (
    <div className="member-page stack">
      <header>
        <p className="eyebrow">Private pair conversations · DEMO</p>
        <h1>Chat</h1>
        <p className="muted">
          Text and deliberate one-time location snapshots only. Push
          notifications are off. Opening a conversation clears your unread state
          without sending a read receipt.
        </p>
      </header>
      <Feedback {...action} />
      {!user.activeVai ? (
        <section className="panel stack">
          <h2>Connect an active V.A.I.</h2>
          <p>
            A visitor or lapsed account can browse, but cannot start or continue
            Chat.
          </p>
          <a className="button" href="/account">
            Open account
          </a>
        </section>
      ) : (
        <div className="two-col">
          <aside className="panel stack">
            <h2>Conversations</h2>
            <button
              className="button secondary"
              disabled={action.busy}
              onClick={() =>
                action.run(() => (selected ? open(selected) : loadThreads()))
              }
            >
              Refresh conversations
            </button>
            {threads.length ? (
              threads.map((thread) => (
                <button
                  className="card"
                  aria-pressed={selected === thread.id}
                  key={thread.id}
                  onClick={() => action.run(() => open(thread.id))}
                >
                  <strong>
                    {thread.other?.platformVai ||
                      thread.other?.name ||
                      "DEMO member"}
                  </strong>
                  <p className="muted">
                    {thread.unread
                      ? `${thread.unread} unread`
                      : "No unread messages"}
                  </p>
                </button>
              ))
            ) : (
              <p className="muted">
                No conversations yet. <a href="/search">Browse profiles</a> to
                start one.
              </p>
            )}
          </aside>
          <section className="panel stack">
            {conversation ? (
              <>
                <header className="stack">
                  <h2>{other?.platformVai || "DEMO member"}</h2>
                  <span className="badge">
                    {other?.activeVai
                      ? "Active DEMO V.A.I."
                      : "No active V.A.I."}
                  </span>
                  <p>
                    TruRevu · DEMO source:{" "}
                    {other?.score ?? other?.truRevu?.score ?? "—"} / 5 ·{" "}
                    {other?.reviewCount ?? other?.truRevu?.reviewCount ?? 0}{" "}
                    review(s)
                  </p>
                  <p className="muted">
                    From elsewhere:{" "}
                    {other?.externalReviews === true ||
                    other?.externalReviews?.length ||
                    other?.hasExternalReviews
                      ? "external links available"
                      : "none supplied"}
                    . External links never change TruRevu.
                  </p>
                </header>
                <div
                  className="stack"
                  role="log"
                  aria-label="Conversation messages"
                >
                  {conversation.messages?.length ? (
                    conversation.messages.map((message) => (
                      <article className="card" key={message.id}>
                        <p className="eyebrow">
                          {message.senderVai ||
                            message.platformVai ||
                            (message.senderId === user.id
                              ? user.platformVai
                              : other?.platformVai) ||
                            "DEMO member"}
                        </p>
                        {message.location ? (
                          <p>
                            One-time location snapshot:{" "}
                            {message.location.latitude},{" "}
                            {message.location.longitude}
                          </p>
                        ) : (
                          <p style={{ whiteSpace: "pre-wrap" }}>
                            {message.text}
                          </p>
                        )}
                        <small className="muted">
                          {date(message.createdAt)}
                        </small>
                      </article>
                    ))
                  ) : (
                    <p className="muted">No messages yet.</p>
                  )}
                </div>
                <form className="stack" onSubmit={send}>
                  <label className="field">
                    Message
                    <textarea
                      rows={3}
                      maxLength={4000}
                      required
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                    />
                  </label>
                  <p className="muted">
                    Phone numbers, email addresses and messaging handles are
                    blocked.
                  </p>
                  <button className="button" disabled={action.busy}>
                    Send message
                  </button>
                </form>
                <details>
                  <summary>Share a one-time location snapshot</summary>
                  <div className="stack">
                    <p>
                      Enter a location to preview. No background location or
                      live tracking is used.
                    </p>
                    <div className="two-col">
                      <label className="field">
                        Latitude
                        <input
                          type="number"
                          min="-90"
                          max="90"
                          step="any"
                          value={coords.latitude}
                          onChange={(e) => {
                            setCoords((c) => ({
                              ...c,
                              latitude: e.target.value,
                            }));
                            setPreview(null);
                            setConsent(false);
                          }}
                        />
                      </label>
                      <label className="field">
                        Longitude
                        <input
                          type="number"
                          min="-180"
                          max="180"
                          step="any"
                          value={coords.longitude}
                          onChange={(e) => {
                            setCoords((c) => ({
                              ...c,
                              longitude: e.target.value,
                            }));
                            setPreview(null);
                            setConsent(false);
                          }}
                        />
                      </label>
                    </div>
                    <button
                      className="button secondary"
                      disabled={
                        action.busy ||
                        coords.latitude === "" ||
                        coords.longitude === ""
                      }
                      onClick={() =>
                        action.run(async () => {
                          const result = await api(
                            `/api/chat/threads/${selected}/location-preview`,
                            {
                              latitude: Number(coords.latitude),
                              longitude: Number(coords.longitude),
                            },
                          );
                          setPreview(result);
                          setConsent(false);
                        })
                      }
                    >
                      Preview location
                    </button>
                    {preview && (
                      <div className="card stack">
                        <strong>Location preview</strong>
                        <p>
                          Latitude {preview.location.latitude}, longitude{" "}
                          {preview.location.longitude}
                        </p>
                        <label className="row">
                          <input
                            type="checkbox"
                            checked={consent}
                            onChange={(e) => setConsent(e.target.checked)}
                          />
                          I permit sending this one-time location to this
                          member.
                        </label>
                        <button
                          className="button"
                          disabled={!consent || action.busy}
                          onClick={() =>
                            action.run(async () => {
                              await api(
                                `/api/chat/threads/${selected}/messages`,
                                {
                                  location: preview.location,
                                  previewToken: preview.previewToken,
                                  consent: true,
                                },
                              );
                              await open(selected);
                            }, "One-time location snapshot saved.")
                          }
                        >
                          Send this location
                        </button>
                      </div>
                    )}
                  </div>
                </details>
                <details>
                  <summary>Block or report this member</summary>
                  <div className="stack">
                    <p className="muted">
                      A block is private; the other member receives no block
                      notice. Block and report are free.
                    </p>
                    <div className="row">
                      <button
                        className="button secondary"
                        disabled={action.busy || !otherId}
                        onClick={() =>
                          action.run(async () => {
                            await api("/api/blocks", { targetUserId: otherId });
                            setUnblocked(false);
                          }, "Member blocked privately.")
                        }
                      >
                        Block member
                      </button>
                      <button
                        className="button secondary"
                        disabled={action.busy || !otherId}
                        onClick={() =>
                          action.run(async () => {
                            await api(
                              `/api/blocks/${otherId}`,
                              undefined,
                              "DELETE",
                            );
                            setUnblocked(true);
                          }, "Your block was removed.")
                        }
                      >
                        Unblock member
                      </button>
                    </div>
                    {unblocked && (
                      <p className="muted">Blocking settings updated.</p>
                    )}
                    <form
                      className="stack"
                      onSubmit={(e) => {
                        e.preventDefault();
                        action.run(async () => {
                          await api("/api/reports", {
                            type: "abuse",
                            details: report,
                            targetUserId: otherId,
                          });
                          setReport("");
                        }, "Report saved to the DEMO moderation queue.");
                      }}
                    >
                      <label className="field">
                        Report details
                        <textarea
                          required
                          maxLength={3000}
                          rows={3}
                          value={report}
                          onChange={(e) => setReport(e.target.value)}
                        />
                      </label>
                      <button
                        className="button secondary"
                        disabled={action.busy}
                      >
                        Send report
                      </button>
                    </form>
                    <a href="/report-trafficking">Report trafficking</a>
                  </div>
                </details>
              </>
            ) : (
              <p className="muted">Select a conversation to begin.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function QueueItem({ item, kind, act, busy }) {
  const [note, setNote] = useState("");
  return (
    <article className="card stack">
      <div className="row">
        <strong>
          {kind === "moderation"
            ? item.payload?.title || item.title || `Profile change ${item.id}`
            : `${item.type || "Report"} ${item.id}`}
        </strong>
        <span className="badge">{item.status}</span>
        {item.priority && (
          <span className="badge">{item.priority} priority</span>
        )}
      </div>
      <p>{item.details || item.payload?.bio || item.bio}</p>
      {item.flags?.length > 0 && (
        <p className="error">Flags: {item.flags.join(", ")}</p>
      )}
      {item.payload?.gallery?.length > 0 && (
        <div className="grid">
          {item.payload.gallery.map((image, i) => (
            <figure key={i}>
              <img
                src={image.dataUrl}
                alt={image.caption || "Photo awaiting moderation"}
                style={{ width: "100%", maxHeight: 240 }}
              />
              <figcaption>{image.caption}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <label className="field">
        Review note
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          required
          maxLength={1000}
        />
      </label>
      <div className="row">
        {(kind === "moderation"
          ? ["approve", "reject"]
          : ["investigating", "resolved", "dismissed"]
        ).map((value) => (
          <button
            key={value}
            className="button secondary"
            disabled={
              busy ||
              !note.trim() ||
              (kind === "moderation" && item.status !== "pending")
            }
            onClick={() => act(item.id, value, note)}
          >
            {value[0].toUpperCase() + value.slice(1)}
          </button>
        ))}
      </div>
      {(item.note || item.action_note) && (
        <p className="muted">Last review: {item.note || item.action_note}</p>
      )}
    </article>
  );
}

function ConfigEditor({ config, save, busy }) {
  const editable = [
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
  const [values, setValues] = useState(() =>
    Object.fromEntries(
      Object.entries(config || {}).filter(([key]) => editable.includes(key)),
    ),
  );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save(values);
      }}
    >
      <p className="muted">
        These are DEMO settings. Real prices and commercial policy remain
        undecided. No change enables live payment processing.
      </p>
      <div className="grid">
        {Object.entries(values)
          .filter(([key]) => !/secret|credential|token/i.test(key))
          .map(([key, value]) => (
            <label className="field" key={key}>
              {key}
              {typeof value === "boolean" ? (
                <input
                  type="checkbox"
                  checked={value}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [key]: e.target.checked }))
                  }
                />
              ) : typeof value === "number" ? (
                <input
                  type="number"
                  step="any"
                  value={value}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [key]: Number(e.target.value) }))
                  }
                />
              ) : Array.isArray(value) ? (
                <textarea
                  rows={3}
                  value={value.join("\n")}
                  onChange={(e) =>
                    setValues((v) => ({
                      ...v,
                      [key]: e.target.value.split("\n").filter(Boolean),
                    }))
                  }
                />
              ) : (
                <input
                  value={String(value)}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [key]: e.target.value }))
                  }
                />
              )}
            </label>
          ))}
      </div>
      <button className="button" disabled={busy}>
        Save DEMO configuration
      </button>
    </form>
  );
}

function ManageRows({ kind, rows = [], save, busy }) {
  const fields =
    kind === "cities"
      ? ["id", "name", "slug", "state", "stateSlug", "country", "countrySlug"]
      : kind === "categories"
        ? ["id", "name", "slug", "description"]
        : ["id", "kind", "slug", "title", "body"];
  const [draft, setDraft] = useState(
    Object.fromEntries(fields.map((key) => [key, ""])),
  );
  const [published, setPublished] = useState(false);
  const blank = () => {
    setDraft(
      Object.fromEntries(
        fields.map((key) => [key, key === "kind" ? "blog" : ""]),
      ),
    );
    setPublished(false);
  };
  return (
    <div className="stack">
      <div className="row">
        <button className="button secondary" onClick={blank}>
          New record
        </button>
        {rows.map((row) => (
          <button
            className="button secondary"
            key={row.id || row.slug}
            onClick={() => {
              setDraft(
                Object.fromEntries(fields.map((key) => [key, row[key] || ""])),
              );
              setPublished(!!row.published);
            }}
          >
            {row.title || row.name || row.slug}
          </button>
        ))}
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save({ ...draft, ...(kind === "cms" ? { published } : {}) });
        }}
      >
        <div className="two-col">
          {fields.map((field) => (
            <label className="field" key={field}>
              {field}
              {field === "body" || field === "description" ? (
                <textarea
                  required
                  rows={4}
                  value={draft[field]}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, [field]: e.target.value }))
                  }
                />
              ) : field === "kind" ? (
                <select
                  required
                  value={draft.kind}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, kind: e.target.value }))
                  }
                >
                  <option value="">Select a content type</option>
                  {["blog", "guide", "glossary", "legal"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              ) : (
                <input
                  required={field !== "id"}
                  value={draft[field]}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, [field]: e.target.value }))
                  }
                />
              )}
            </label>
          ))}
        </div>
        {kind === "cms" && (
          <label className="row">
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
            />
            Publish in the local DEMO. Copy marked [COPY PENDING] stays
            unpublished.
          </label>
        )}
        <button className="button" disabled={busy}>
          Save{" "}
          {kind === "cms" ? "content" : kind === "cities" ? "city" : "category"}
        </button>
      </form>
    </div>
  );
}

export function AdminPage({ user }) {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("moderation");
  const action = useAction();
  const load = useCallback(async () => setData(await api("/api/admin")), []);
  useEffect(() => {
    if (user?.role === "admin") action.run(load);
  }, [user?.id]);
  if (!user) return <SignInRequired />;
  if (user.role !== "admin")
    return (
      <section className="member-page panel">
        <h1>Administrator access required</h1>
        <p>This account cannot review members or change configuration.</p>
      </section>
    );
  const mutate = (path, body, message) =>
    action.run(async () => {
      const result = await api(path, body);
      await load();
      return result;
    }, message);
  return (
    <div className="member-page stack">
      <header>
        <p className="eyebrow">Administration · local DEMO</p>
        <h1>Review & manage</h1>
        <p className="muted">
          All reports and records shown here are synthetic local data. Review
          actions are recorded.
        </p>
      </header>
      <Feedback {...action} />
      <nav className="row" aria-label="Admin sections">
        {[
          "moderation",
          "reports",
          "members",
          "configuration",
          "cities",
          "categories",
          "cms",
          "leads",
        ].map((value) => (
          <button
            key={value}
            className={`button ${tab === value ? "" : "secondary"}`}
            onClick={() => setTab(value)}
          >
            {value[0].toUpperCase() + value.slice(1)}
          </button>
        ))}
      </nav>
      {!data ? (
        <p role="status">Loading administration…</p>
      ) : (
        <section className="panel stack">
          <h2>{tab[0].toUpperCase() + tab.slice(1)}</h2>
          {tab === "moderation" || tab === "reports" ? (
            data[tab]?.length ? (
              data[tab].map((item) => (
                <QueueItem
                  key={item.id}
                  item={item}
                  kind={tab}
                  busy={action.busy}
                  act={(id, value, note) =>
                    mutate(
                      `/api/admin/${tab}/${id}`,
                      { action: value, note },
                      "Review action recorded.",
                    )
                  }
                />
              ))
            ) : (
              <p className="muted">No items in this queue.</p>
            )
          ) : tab === "configuration" ? (
            <ConfigEditor
              key={JSON.stringify(data.config)}
              config={data.config}
              busy={action.busy}
              save={(keys) =>
                mutate("/api/admin/config", keys, "DEMO configuration saved.")
              }
            />
          ) : ["cities", "categories", "cms"].includes(tab) ? (
            <ManageRows
              key={tab}
              kind={tab}
              rows={data[tab]}
              busy={action.busy}
              save={(draft) =>
                mutate(`/api/admin/${tab}`, draft, "Record saved.")
              }
            />
          ) : tab === "members" ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Role</th>
                    <th>Platform V.A.I.</th>
                    <th>DEMO state</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.members?.map((member) => (
                    <tr key={member.id}>
                      <td>{member.email}</td>
                      <td>{member.role}</td>
                      <td>{member.platformVai || "None"}</td>
                      <td>
                        {member.activeVai ? "Active" : "Inactive / lapsed"}
                      </td>
                      <td>
                        <button
                          className="button secondary"
                          disabled={action.busy || !member.platformVai}
                          onClick={() =>
                            mutate(
                              `/api/admin/members/${member.id}`,
                              { active: !member.activeVai },
                              `DEMO member ${member.activeVai ? "lapsed" : "reactivated"}.`,
                            )
                          }
                        >
                          {member.activeVai
                            ? "Lapse DEMO V.A.I."
                            : "Reactivate DEMO V.A.I."}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="stack">
              {data.leads?.length ? (
                data.leads.map((lead) => (
                  <article className="card" key={lead.id}>
                    <strong>
                      {lead.kind || lead.type} · {lead.name || lead.email}
                    </strong>
                    <p>
                      {lead.message ||
                        lead.details ||
                        "Newsletter subscription"}
                    </p>
                    <p className="muted">
                      {lead.email} · {date(lead.createdAt || lead.created_at)}
                    </p>
                  </article>
                ))
              ) : (
                <p className="muted">
                  No enquiries or newsletter subscriptions yet.
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

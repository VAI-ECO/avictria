import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ChainPassBox,
  VaiBadge,
  LevelGate,
} from "../../packages/vai-platform-kit/chainpass/components.jsx";
import { siteSettings } from "../../packages/vai-platform-kit/chainpass/identity.mjs";
import "./style.css";

const settings = siteSettings({
  siteId: "blank-go-consumer",
  requiredLevel: "GO",
  modules: { chat: false, trurevu: false, booking: false },
});
async function api(path, body) {
  const response = await fetch("/api/go/" + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : {},
    credentials: "same-origin",
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error ?? "DEMO request refused");
  return value;
}
function App() {
  const [state, setState] = useState(null),
    [config, setConfig] = useState(null),
    [error, setError] = useState("");
  const refresh = () =>
    api("session")
      .then(setState)
      .catch(() => setError("The GO test server is unavailable."));
  useEffect(() => {
    refresh();
  }, []);
  async function start() {
    try {
      setConfig(await api("challenge"));
      setError("");
    } catch {
      setError("Could not create a DEMO challenge.");
    }
  }
  async function attach(code) {
    await api("attach", { code });
    setConfig(null);
    await refresh();
  }
  return (
    <main>
      <div className="kicker">SECOND CONSUMER · DEMO ONLY</div>
      <h1>A blank GO-level site.</h1>
      <p>
        This separate app consumes only the neutral ChainPass package. It has
        its own platform number and persisted session.
      </p>
      <div className="status">
        <VaiBadge
          identity={state?.identity}
          requiredLevel={settings.requiredLevel}
        />
      </div>
      <LevelGate
        identity={state?.identity}
        requiredLevel="GO"
        fallback={
          <p>Use the separate-origin DEMO box to enter this test site.</p>
        }
      >
        <p className="success">
          GO site access is active for this synthetic session.
        </p>
      </LevelGate>
      <dl>
        <dt>Required level</dt>
        <dd>GO</dd>
        <dt>Site ID</dt>
        <dd>{settings.siteId}</dd>
        <dt>Chat</dt>
        <dd>Not enabled</dd>
        <dt>TruRevu</dt>
        <dd>Not enabled</dd>
        <dt>Real identity checks</dt>
        <dd>Not connected</dd>
      </dl>
      <button onClick={start}>
        {state?.identity ? "Refresh DEMO sign-in" : "Sign in — DEMO"}
      </button>
      {state?.identity && (
        <button
          className="secondary"
          onClick={async () => {
            await api("logout", {});
            setConfig(null);
            refresh();
          }}
        >
          Sign out
        </button>
      )}
      {config && <ChainPassBox configuration={config} onCode={attach} />}
      {error && <p role="alert">{error}</p>}
      <footer>
        Neutral placeholders. Synthetic data. No real KYC, payments, Chat or
        reviews.
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")).render(<App />);

import React, { useEffect, useRef, useState } from "react";
import { formatPlatformVai, hasActiveVai } from "./identity.mjs";

export function VaiBadge({ identity, requiredLevel = "GO" }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!hasActiveVai(identity, requiredLevel))
    return <span className="vai-inactive">V.A.I. inactive</span>;
  return (
    <span
      className="vai-badge"
      title="Synthetic DEMO credential only. No identity verification has occurred."
    >
      ◇ DEMO V.A.I. · {formatPlatformVai(identity.platformVai ?? identity.vai)}
    </span>
  );
}

export function LevelGate({
  identity,
  requiredLevel = "GO",
  children,
  fallback = null,
}) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return hasActiveVai(identity, requiredLevel) ? children : fallback;
}

/** Root input lives exclusively inside the separate-origin DEMO box. */
export function ChainPassBox({ configuration, onCode, onAssertion, onError }) {
  const frame = useRef(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const brokerOrigin = configuration?.brokerOrigin ?? "http://127.0.0.1:4174";
  const callback = onCode ?? onAssertion;
  useEffect(() => {
    const receive = async (event) => {
      if (
        event.origin !== brokerOrigin ||
        event.source !== frame.current?.contentWindow ||
        event.data?.type !== "chainpass:demo-code" ||
        typeof event.data.code !== "string" ||
        !/^[a-f0-9]{64}$/.test(event.data.code) ||
        busy
      )
        return;
      setBusy(true);
      setError("");
      try {
        await callback?.(event.data.code);
      } catch {
        const message =
          "The DEMO code could not be attached. Refresh the box and try again.";
        setError(message);
        onError?.(message);
      } finally {
        setBusy(false);
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [brokerOrigin, callback, busy, onError]);
  if (!configuration?.challenge)
    return <p role="status">Preparing the separate ChainPass DEMO box…</p>;
  const query = new URLSearchParams({
    siteId: configuration.siteId,
    challenge: configuration.challenge,
    parentOrigin: configuration.parentOrigin ?? window.location.origin,
    level: configuration.requiredLevel ?? "PRO",
  });
  return (
    <div className="chainpass-box">
      <p className="demo-label">
        DEMO adapter · no KYC or real identity verification
      </p>
      <iframe
        ref={frame}
        title="Separate-origin ChainPass DEMO sign-in box"
        src={`${brokerOrigin}/box?${query}`}
        sandbox="allow-scripts allow-same-origin allow-forms"
        referrerPolicy="no-referrer"
        style={{
          width: "100%",
          minHeight: 340,
          border: "1px solid var(--line, #cbd5e1)",
          borderRadius: 12,
        }}
      />
      {busy && <p role="status">Attaching the one-time DEMO credential…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

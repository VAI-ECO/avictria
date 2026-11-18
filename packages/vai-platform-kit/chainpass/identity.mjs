// Platform parser/formatter is reused unchanged from the existing consumer client.
import { parsePlatformVai, formatPlatformVai } from "./upstream/platformVai.ts";
export { parsePlatformVai, formatPlatformVai };

export const VAI_LEVELS = Object.freeze(["GO", "ACCESS", "PRO"]);
export const ASSERTION_KEYS = Object.freeze([
  "mode",
  "siteId",
  "challenge",
  "platformVai",
  "level",
  "activeUntil",
  "originatingPlatform",
  "maskedPriorVais",
]);

/** Closed DEMO-only shape. A browser object is never evidence for a live badge. */
export function parseDemoAssertion(raw) {
  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    Object.keys(raw).length !== ASSERTION_KEYS.length ||
    !ASSERTION_KEYS.every((key) => Object.hasOwn(raw, key)) ||
    raw.mode !== "DEMO" ||
    typeof raw.siteId !== "string" ||
    !/^[a-z0-9-]{1,64}$/.test(raw.siteId) ||
    typeof raw.challenge !== "string" ||
    !/^[a-f0-9]{64}$/.test(raw.challenge) ||
    !parsePlatformVai(raw.platformVai) ||
    !VAI_LEVELS.includes(raw.level) ||
    typeof raw.activeUntil !== "string" ||
    !Number.isFinite(Date.parse(raw.activeUntil)) ||
    typeof raw.originatingPlatform !== "boolean" ||
    !Array.isArray(raw.maskedPriorVais) ||
    raw.maskedPriorVais.length > 20 ||
    !raw.maskedPriorVais.every(
      (v) => typeof v === "string" && /^XXX-XX\d{3}$/.test(v),
    )
  ) {
    throw new Error("Invalid DEMO platform assertion");
  }
  return Object.freeze({
    ...raw,
    platformVai: parsePlatformVai(raw.platformVai),
    maskedPriorVais: Object.freeze([...raw.maskedPriorVais]),
  });
}

export function hasActiveVai(identity, requiredLevel = "GO", now = Date.now()) {
  if (
    !identity ||
    !VAI_LEVELS.includes(requiredLevel) ||
    identity.mode !== "DEMO" ||
    identity.status === "lapsed" ||
    identity.status === "inactive" ||
    identity.active === false ||
    !parsePlatformVai(identity.platformVai ?? identity.vai) ||
    !VAI_LEVELS.includes(identity.level)
  )
    return false;
  const expires = Date.parse(identity.activeUntil ?? identity.expiresAt ?? "");
  return (
    Number.isFinite(expires) &&
    expires > now &&
    VAI_LEVELS.indexOf(identity.level) >= VAI_LEVELS.indexOf(requiredLevel)
  );
}

export function siteSettings(settings) {
  if (
    !settings ||
    !/^[a-z0-9-]{1,64}$/.test(settings.siteId) ||
    !VAI_LEVELS.includes(settings.requiredLevel)
  )
    throw new Error("Invalid platform settings");
  return Object.freeze({
    ...settings,
    modules: Object.freeze({ ...(settings.modules ?? {}) }),
    brand: Object.freeze({ ...(settings.brand ?? {}) }),
  });
}

/** A host must adapt the existing protected ChainPass client after an approved endpoint is available. */
export function liveChainPassClient() {
  throw new Error(
    "BLOCKED: approved ChainPass platform registration and host integration are not configured",
  );
}

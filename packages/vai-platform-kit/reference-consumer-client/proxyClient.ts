// The browser's one way to call a PROTECTED chainpass-proxy action (APP-BRIDGE-01).
//
// LAW-18: the browser never holds a ChainPass credential and never calls ChainPass. It calls the
// Vairify proxy, which holds the platform key. A protected action needs the session's three
// proofs: the HttpOnly cookie (credentials: "include"), the in-memory proof token and the CSRF token.
//
// Errors carry a coarse `kind` so a screen can say something useful ("sign in again" vs
// "try again later") without ever seeing, and therefore without ever displaying, where or why the
// service failed. `code` is the proxy's short error word and is for tests and logs, not for users.
import { sessionCredentialHeaders } from "../session";
import { apiBaseUrl } from "../urls";

export type BridgeFailureKind = "session" | "not_permitted" | "conflict" | "invalid" | "unavailable";

const SESSION_CODES: ReadonlySet<string> = new Set([
  "authentication_required",
  "cookie_required",
  "proof_required",
  "invalid_session",
  "session_revoked",
  "csrf_mismatch",
]);

export function classifyBridgeFailure(code: string | null): BridgeFailureKind {
  if (code && SESSION_CODES.has(code)) return "session";
  if (code === "not_permitted") return "not_permitted";
  if (code === "agreement_conflict") return "conflict";
  if (code === "invalid_request" || code === "invalid_parties") return "invalid";
  return "unavailable";
}

export class ChainpassBridgeError extends Error {
  readonly kind: BridgeFailureKind;
  /** The HTTP status of the refusal, or null when there was no response at all (a network failure). */
  readonly status: number | null;
  readonly code: string | null;
  constructor(status: number | null, code: string | null) {
    super(`chainpass-proxy refused (${status ?? "no response"})`);
    this.name = "ChainpassBridgeError";
    this.status = status;
    this.code = code;
    this.kind = classifyBridgeFailure(code);
  }
}

export async function invokeProtectedProxy(action: string, args: unknown[]): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/functions/v1/chainpass-proxy`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        ...sessionCredentialHeaders({ mutation: true }),
      },
      credentials: "include",
      body: JSON.stringify({ action, args }),
    });
  } catch {
    throw new ChainpassBridgeError(null, null); // network failure: unavailable
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const record = typeof payload === "object" && payload !== null && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : null;

  if (!response.ok) {
    throw new ChainpassBridgeError(response.status, typeof record?.error === "string" ? record.error : null);
  }
  // A 200 without a result is not a result.
  if (!record || record.result === undefined || record.result === null) {
    throw new ChainpassBridgeError(response.status, "malformed");
  }
  return record.result;
}

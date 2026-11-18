import { parseDemoAssertion } from "./identity.mjs";

/** Server-only redemption. Never import a platform credential into a browser. */
export async function redeemDemoCode(
  code,
  {
    brokerOrigin = "http://127.0.0.1:4174",
    secret,
    fetch: fetchImpl = globalThis.fetch,
  } = {},
) {
  if (
    typeof code !== "string" ||
    !/^[a-f0-9]{64}$/.test(code) ||
    typeof secret !== "string" ||
    secret.length < 32
  )
    throw new Error("DEMO redemption unavailable");
  const origin = new URL(brokerOrigin);
  if (
    origin.origin !== brokerOrigin ||
    origin.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname)
  )
    throw new Error("DEMO broker must be loopback only");
  let response;
  try {
    response = await fetchImpl(brokerOrigin + "/redeem", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-demo-broker-key": secret,
      },
      body: JSON.stringify({ code }),
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
  } catch {
    throw new Error("DEMO broker unavailable");
  }
  if (!response.ok) throw new Error("DEMO code expired, used or refused");
  return parseDemoAssertion(await response.json());
}

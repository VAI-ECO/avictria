/** VAIRIFY products opt in separately. This module is not part of the neutral identity package. */
export const SHARED_CRITERIA = Object.freeze([
  "punctuality",
  "attitude",
  "communication",
]);
export const MAX_COMMENT_CODEPOINTS = 400;
export const codepointLength = (value) => [...String(value)].length;

export function parseDemoReview(raw) {
  if (
    !raw ||
    raw.mode !== "DEMO" ||
    raw.qualifyingEncounter !== true ||
    !/^[A-Z]{3}-?\d{5}$/.test(raw.reviewerVai ?? "") ||
    !["provider", "client"].includes(raw.subjectType) ||
    typeof raw.comment !== "string" ||
    codepointLength(raw.comment) > MAX_COMMENT_CODEPOINTS
  )
    throw new Error("Invalid synthetic TruRevu record");
  const keys = [
    ...SHARED_CRITERIA,
    raw.subjectType === "provider" ? "experience" : "financialCompliance",
  ];
  const criteria = raw.criteria;
  if (
    !criteria ||
    Object.keys(criteria).length !== 4 ||
    !keys.every(
      (k) =>
        Number.isInteger(criteria[k]) && criteria[k] >= 1 && criteria[k] <= 5,
    )
  )
    throw new Error("Invalid synthetic TruRevu criteria");
  return Object.freeze({
    mode: "DEMO",
    id: String(raw.id),
    reviewerVai: raw.reviewerVai,
    subjectType: raw.subjectType,
    qualifyingEncounter: true,
    criteria: Object.freeze({ ...criteria }),
    overall: keys.reduce((sum, k) => sum + criteria[k], 0) / 4,
    comment: raw.comment,
    publishedAt: raw.publishedAt ?? null,
  });
}

/** @typedef {{getHistory(subjectId:string):Promise<{mode:'DEMO',reviews:readonly object[],summary:object}>}} TruRevuSource */
/** Read-only synthetic adapter; there is deliberately no review-writing API. */
export class DemoTruRevuSource {
  constructor(fixtures = {}) {
    this.fixtures = new Map(
      Object.entries(fixtures).map(([id, reviews]) => [
        id,
        Object.freeze(reviews.map(parseDemoReview)),
      ]),
    );
  }
  async getHistory(subjectId) {
    const reviews = this.fixtures.get(subjectId) ?? Object.freeze([]);
    return Object.freeze({
      mode: "DEMO",
      reviews,
      summary: Object.freeze({
        mode: "DEMO",
        count: reviews.length,
        overall: reviews.length
          ? reviews.reduce((sum, r) => sum + r.overall, 0) / reviews.length
          : null,
      }),
    });
  }
}

export class LiveTruRevuSource {
  async getHistory() {
    throw new Error(
      "BLOCKED: approved cross-platform scope, permission and live TruRevu integration are unavailable",
    );
  }
}

export function vairifyBookingUrl(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !["vairify.io", "www.vairify.io", "app.vairify.io"].includes(url.hostname)
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

export async function requestLiveVaiCheck() {
  throw new Error(
    "BLOCKED: live VAI-CHECK is not configured; no face scan or meeting confirmation has occurred",
  );
}

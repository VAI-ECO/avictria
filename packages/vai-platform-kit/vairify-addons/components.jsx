import React from "react";
import { vairifyBookingUrl } from "./trurevu.mjs";

export function TruRevuSummary({ summary }) {
  if (!summary) return <span>TruRevu unavailable</span>;
  const count = Number(summary.count ?? summary.reviewCount ?? 0);
  const score = summary.overall ?? summary.score ?? null;
  return (
    <span className="trurevu-summary">
      {summary.mode === "DEMO" && <small>DEMO · </small>}
      {count > 0 && Number.isFinite(Number(score))
        ? `★ ${Number(score).toFixed(1)} · ${count} ${count === 1 ? "review" : "reviews"}`
        : "No TruRevu history"}
    </span>
  );
}

export function TruRevuHistory({ reviews = [], summary }) {
  return (
    <section aria-label="TruRevu history">
      <h3>
        TruRevu <small>DEMO source</small>
      </h3>
      <p>
        Synthetic encounter records only. No real face scans or identity checks
        occurred.
      </p>
      {summary && <TruRevuSummary summary={summary} />}
      {!reviews.length && <p>No synthetic TruRevu history to display.</p>}
      {reviews.map((review, index) => (
        <article className="review" key={review.id ?? index}>
          <strong>{review.reviewerVai ?? review.reviewer_vai}</strong>
          <span>
            {" "}
            · DEMO
            {Number.isFinite(Number(review.overall ?? review.score))
              ? ` · ★ ${Number(review.overall ?? review.score).toFixed(1)}`
              : ""}
          </span>
          <p>{review.comment}</p>
          {(review.criteria ?? review.ratings) && (
            <dl>
              {Object.entries(review.criteria ?? review.ratings)
                .filter(([key]) => key !== "hygiene")
                .map(([key, value]) => (
                  <React.Fragment key={key}>
                    <dt>
                      {key === "financialCompliance"
                        ? "Financial compliance"
                        : key[0].toUpperCase() + key.slice(1)}
                    </dt>
                    <dd>{value}/5</dd>
                  </React.Fragment>
                ))}
            </dl>
          )}
        </article>
      ))}
      <p className="fine-print">
        Only a qualifying VAI-CHECK encounter can create a TruRevu review.
        Reviews cannot be written here.
      </p>
    </section>
  );
}

export function BookOnVairify({ url }) {
  const safe = vairifyBookingUrl(url);
  return safe ? (
    <a href={safe} target="_blank" rel="noopener noreferrer">
      Book on VAIRIFY ↗
    </a>
  ) : null;
}

import { parseDemoReview } from "../packages/vai-platform-kit/vairify-addons/trurevu.mjs";

/** Read-only SQLite fixture adapter implementing the shared TruRevuSource boundary.
 * Synthetic fixtures are not imported from VAIRIFY and prove no real encounter.
 */
export class SqliteDemoTruRevuSource {
  constructor(db) {
    this.db = db;
  }
  getHistorySync(subjectId) {
    const account = this.db
      .prepare("SELECT role FROM accounts WHERE id=?")
      .get(subjectId);
    const reviews = this.db
      .prepare(
        "SELECT * FROM demo_reviews WHERE user_id=? ORDER BY created_at DESC",
      )
      .all(subjectId)
      .map((row) => {
        const review = parseDemoReview({
          mode: "DEMO",
          id: row.id,
          reviewerVai: row.reviewer_vai,
          subjectType: account?.role === "provider" ? "provider" : "client",
          qualifyingEncounter: true,
          criteria: JSON.parse(row.ratings),
          comment: row.comment,
          publishedAt: row.created_at,
        });
        return {
          ...review,
          reviewerVai: `${review.reviewerVai.slice(0, 3)}-${review.reviewerVai.slice(3)}`,
          ratings: review.criteria,
          score: review.overall,
          createdAt: review.publishedAt,
          source: "Synthetic DEMO encounter fixture",
        };
      });
    return {
      mode: "DEMO",
      reviews,
      summary: {
        mode: "DEMO",
        count: reviews.length,
        overall: reviews.length
          ? reviews.reduce((sum, r) => sum + r.overall, 0) / reviews.length
          : null,
      },
    };
  }
  async getHistory(subjectId) {
    return this.getHistorySync(subjectId);
  }
}

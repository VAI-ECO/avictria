import { randomUUID } from "node:crypto";

/** @typedef {{mode:'DEMO',receiptId:string,credits:number,cashMoved:false}} PaymentReceipt */
/** PaymentProvider boundary. A live implementation is intentionally absent. */
export class DemoPaymentProvider {
  /** @returns {Promise<PaymentReceipt>} */
  async topup({ credits, dollarQuote }) {
    if (!Number.isSafeInteger(credits) || credits <= 0)
      throw new Error("Invalid DEMO credits");
    return {
      mode: "DEMO",
      receiptId: `demo-${randomUUID()}`,
      credits,
      dollarQuote,
      cashMoved: false,
    };
  }
}

export class BlockedLivePaymentProvider {
  async topup() {
    throw new Error(
      "BLOCKED: payment processor and prices await owner decisions.",
    );
  }
}

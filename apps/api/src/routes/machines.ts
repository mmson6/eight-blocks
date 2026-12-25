import type { App } from "@hereabouts/backend";
import { boxNews, stripeNews } from "@hereabouts/contracts";
import { NotSigned, Refused } from "@hereabouts/core";
import type { Open } from "../open";

/** Messages from other computers. Each one proves itself with a signature over its text. */
export function machineRoutes(open: Open, app: App) {
  open(stripeNews, async ({ request }) => {
    try {
      const news = await app.payments.readNews(
        String(request.body ?? ""),
        String(request.headers["stripe-signature"] ?? ""),
      );
      if (news.kind === "payment") {
        const { about } = await app.payments.state(news.paymentId);
        // A payment for postage is one of its own, with its own row.
        await ("postagePaymentId" in about ? app.settlePostage : app.settlePayment)(news.paymentId);
      }
      if (news.kind === "refund") await app.settleRefund(news);
      if (news.kind === "payout") await app.payoutNews(news);
      if (news.kind === "account") await app.shopAccountNews(news.accountId);
    } catch (error) {
      if (error instanceof NotSigned) throw new Refused("not_yours", { why: "signature" });
      throw error;
    }
    return { received: true as const };
  });

  open(boxNews, async ({ request }) => {
    try {
      const news = await app.labels.readNews(
        String(request.body ?? ""),
        String(request.headers["x-hmac-signature"] ?? ""),
      );
      await app.boxNews(news);
    } catch (error) {
      if (error instanceof NotSigned) throw new Refused("not_yours", { why: "signature" });
      throw error;
    }
    return { received: true as const };
  });
}

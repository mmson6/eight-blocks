import type { App } from "@hereabouts/backend";
import { stripeNews } from "@hereabouts/contracts";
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
      if (news.kind === "payment") await app.settlePayment(news.paymentId);
    } catch (error) {
      if (error instanceof NotSigned) throw new Refused("not_yours", { why: "signature" });
      throw error;
    }
    return { received: true as const };
  });
}

import type { App } from "@hereabouts/backend";
import { boxNews, letterNews, storeNews, stripeNews } from "@hereabouts/contracts";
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
        // A payment for postage is one of its own, with its own row, and so is one for the bill of a business.
        const settle =
          "postagePaymentId" in about
            ? app.settlePostage
            : "billId" in about
              ? app.wholesaleBills.settle
              : app.settlePayment;
        await settle(news.paymentId);
      }
      if (news.kind === "refund") await app.settleRefund(news);
      if (news.kind === "payout") await app.payoutNews(news);
      if (news.kind === "account") await app.shopAccountNews(news.accountId);
      if (news.kind === "dispute") await app.disputeNews(news.disputeId);
    } catch (error) {
      if (error instanceof NotSigned) throw new Refused("not_yours", { why: "signature" });
      throw error;
    }
    return { received: true as const };
  });

  open(letterNews, async ({ request }) => {
    const domain = app.config.mail.costsDomain;
    const header = (name: string) => String(request.headers[name] ?? "");
    try {
      const news = await app.letterBox.readNews(String(request.body ?? ""), {
        id: header("svix-id"),
        at: header("svix-timestamp"),
        signature: header("svix-signature"),
      });
      if (news?.kind === "letter") {
        if (domain) await app.letters.came(news, domain);
      } else if (news) await app.mailCameBack(news);
    } catch (error) {
      if (error instanceof NotSigned) throw new Refused("not_yours", { why: "signature" });
      throw error;
    }
    return { received: true as const };
  });

  open(boxNews, async ({ request }) => {
    try {
      const header = (name: string) => String(request.headers[name] ?? "");
      const newer = header("x-hmac-signature-v2");
      const news = await app.labels.readNews(String(request.body ?? ""), {
        signature: header("x-hmac-signature"),
        newer: newer ? { signature: newer, at: header("x-timestamp"), path: header("x-path") } : null,
      });
      if (news?.kind === "measured") await app.boxMeasured(news);
      else if (news) await app.boxNews(news);
    } catch (error) {
      if (error instanceof NotSigned) throw new Refused("not_yours", { why: "signature" });
      throw error;
    }
    return { received: true as const };
  });

  open(storeNews, async ({ request }) => {
    const header = (name: string) => String(request.headers[name] ?? "");
    try {
      const news = app.salesSystems.shopify.readNews(
        String(request.body ?? ""),
        header("x-shopify-topic"),
        header("x-shopify-hmac-sha256"),
      );
      if (news) await app.storeNews(news);
    } catch (error) {
      // They try it with a wrong signature themselves, and want a 401.
      if (error instanceof NotSigned) throw new Refused("sign_in", { why: "signature" });
      throw error;
    }
    return { received: true as const };
  });
}

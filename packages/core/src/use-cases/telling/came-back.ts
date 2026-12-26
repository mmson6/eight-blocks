import type { MailNews } from "../../ports/letter-box";
import type { Secrets } from "../../ports/secrets";
import { SYSTEM } from "../../shared/who";
import { maskEmail } from "../asks";
import type { TellingDeps } from "./once-a-day";

/**
 * An email of ours did not arrive: the note stands at the order, so somebody can say it at the counter (Web 7.8, 10.3).
 * Whoever calls it spam gets nothing any more that they could switch off themselves. News about an order still go out.
 */
export const makeMailCameBack =
  ({ unit, clock, secrets }: TellingDeps & { readonly secrets: Pick<Secrets, "fingerprint"> }) =>
  (news: Exclude<MailNews, { kind: "letter" }>): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const at = clock.now();
      const letter = await tx.telling.cameBack(news.ref, at);
      if (!letter) return;
      const email = letter.to.toLowerCase();
      // The giver is the only one who knows another address of their friend.
      if (
        letter.template === "gift_ask" &&
        letter.orderId &&
        (await tx.gifts.cameBack(letter.orderId, { email, at }))
      )
        await tx.outbox.add({ kind: "email", email: "gift_unreachable", about: { orderId: letter.orderId } });
      if (news.kind !== "spam") return;
      await tx.asks.stop(
        {
          emailHash: secrets.fingerprint(email),
          shownAs: maskEmail(email),
          topic: "everything",
          roasteryId: null,
        },
        at,
      );
    });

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
      const to = await tx.telling.cameBack(news.ref, at);
      if (news.kind !== "spam" || !to) return;
      const email = to.toLowerCase();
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

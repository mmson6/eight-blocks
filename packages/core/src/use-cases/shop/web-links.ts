import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { SYSTEM } from "../../shared/who";
import type { Member } from "../orders/shop";
import type { Tx } from "../tx";

// A page of the website, opened from the app and signed in (roasters 8.9, rule 92). The link works once and for one minute. The page ends together
// with the sign-in of the app, and on a tablet of the shop together with "It is me": otherwise the next person could still open the numbers.

export interface WebLinkRecord {
  readonly userId: string;
  /** The sign-in of the app from which it was opened. */
  readonly sessionId: string;
  readonly path: string;
  /** null: as long as the app is signed in. */
  readonly endsAt: Date | null;
}
export interface WebLinks {
  add(o: WebLinkRecord & { readonly tokenHash: string; readonly until: Date }): Promise<void>;
  /** Once. After that the same link leads nowhere. */
  take(tokenHash: string, now: Date): Promise<WebLinkRecord | null>;
  /** The page in the browser has a sign-in of its own, and it hangs on that of the app. */
  hang(pageSessionId: string, sessionId: string): Promise<void>;
}

const GOOD_FOR = 60_000;

export function makeWebLinks({
  unit,
  clock,
  secrets,
}: {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
}) {
  const hashOf = (token: string) => secrets.fingerprint(`web:${token}`);
  return {
    make: (o: WebLinkRecord): Promise<{ readonly token: string; readonly until: Date }> =>
      unit.run(SYSTEM, async (tx) => {
        const token = secrets.token();
        const until = new Date(clock.now().getTime() + GOOD_FOR);
        await tx.webLinks.add({ ...o, tokenHash: hashOf(token), until });
        return { token, until };
      }),
    /** null: used, too late, or signed out in the meantime. */
    take: (token: string): Promise<WebLinkRecord | null> =>
      unit.run(SYSTEM, (tx) => tx.webLinks.take(hashOf(token), clock.now())),
    hang: (pageSessionId: string, sessionId: string): Promise<void> =>
      unit.run(SYSTEM, (tx) => tx.webLinks.hang(pageSessionId, sessionId)),
    /**
     * What does not open on a device of the shop: a sign-in at a bank or at Square would stay in it for the next person, and so would a file
     * with amounts. Whoever presses twice gets it once.
     */
    sendTo: (
      m: Member,
      o: { readonly to: string; readonly what: "page" | "file"; readonly deviceId: string },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const minute = clock.now().toISOString().slice(0, 16);
        if (!(await tx.once(`go_on_here:${m.userId}:${o.to}:${minute}`))) return;
        await tx.outbox.add({
          kind: "email",
          email: "go_on_here",
          about: {
            shopId: m.shopId,
            userId: m.userId,
            to: o.to,
            what: o.what,
            device: o.deviceId,
            at: minute,
          },
        });
      }),
  };
}

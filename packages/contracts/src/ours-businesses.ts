import { z } from "zod";
import { Cents, Day } from "./common";
import { endpoint } from "./endpoint";
import { CompanyKind } from "./wholesale";

// Our own page about businesses that buy coffee (docs/WHOLESALE.md): who owes us, who to call, and what they order.

const Contact = z.object({ email: z.string(), phone: z.string().nullable() });

export const listOurBusinesses = endpoint({
  id: "listOurBusinesses",
  method: "GET",
  path: "/v1/admin/businesses",
  door: "us",
  what: "Cafés and offices that buy here, and the invoices of ours that they have not paid.",
  answer: z.object({
    today: Day,
    /** What went out in thirty days, and what we take of it. */
    month: z.object({ coffeeCents: Cents, feeCents: Cents, orders: z.number() }),
    unpaid: z.array(
      z.object({
        number: z.string(),
        company: Contact.extend({ name: z.string() }),
        /** With its sales tax. */
        cents: Cents,
        dueOn: Day,
        daysLate: z.number(),
        status: z.enum(["due", "on_its_way"]),
        /** They cannot order anything until it is paid. */
        stopsOrders: z.boolean(),
        /** It was paid once, and a bank took the money back. */
        cameBack: z.boolean(),
        /** Whose money it is. */
        shops: z.array(z.object({ name: z.string(), cents: Cents })),
      }),
    ),
    businesses: z.array(
      Contact.extend({
        id: z.string(),
        name: z.string(),
        kind: CompanyKind,
        city: z.string(),
        since: Day,
        /** Roasters that said yes. */
        shops: z.array(z.string()),
        /** Roasters that have not answered yet. */
        asked: z.number(),
        lastOutOn: Day.nullable(),
        /** What went out in thirty days. */
        coffeeCents: Cents,
      }),
    ),
  }),
});
export type OurBusinesses = z.infer<typeof listOurBusinesses.answer>;

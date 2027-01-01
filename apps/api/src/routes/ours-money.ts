import type { App } from "@eightblocks/backend";
import { getHowItGoes, getLedger, getOurMoney, listOurBusinesses, settleBooks } from "@eightblocks/contracts";
import type { PlainDate } from "@eightblocks/core";
import type { Open } from "../open";
import { iso, isoOrNull, sent } from "../views";
import { oneOfUs } from "./ours-day";

/** Our own books (Web 10.15), and the businesses that owe us something. */
export function oursMoneyRoutes(open: Open, app: App) {
  const pages = app.pages.oursMoney;
  open(listOurBusinesses, async () => sent(await app.pages.oursBusinesses.list()));
  open(getHowItGoes, ({ query }) => app.pages.oursNumbers.howItGoes(query.city ?? null));
  type Entry = Awaited<ReturnType<typeof pages.page>>["entries"][number];
  const entry = (e: Entry) => ({ ...e, at: iso(e.at), lines: [...e.lines] });

  open(getOurMoney, async ({ query }) => {
    const { held, tax, books, states, entries, ...page } = await pages.page(query);
    return {
      ...page,
      heldCents: held,
      tax: { shopsCents: tax.shops, usCents: tax.us },
      books: {
        lastDay: books.lastDay,
        checkedAt: isoOrNull(books.checkedAt),
        open: books.open.map((d) => ({
          day: d.day,
          missingCents: d.missing,
          differences: d.differences.map((x) => ({
            what: x.what,
            ref: x.ref,
            theirsCents: x.theirs,
            oursCents: x.ours,
          })),
        })),
      },
      states: states.map((s) => ({
        region: s.region,
        soldCents: s.sold,
        lineCents: s.line,
        weFile: s.weFile,
      })),
      entries: entries.map(entry),
    };
  });
  open(settleBooks, (call) => app.ourBooks.settle(oneOfUs(call), call.params.day as PlainDate, call.body));
  open(getLedger, async ({ query }) => {
    const { entries, ...file } = await pages.ledger(query.month);
    return { ...file, entries: entries.map(entry) };
  });
}

import { getLedger } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { ask } from "../../../../src/server/api";
import { csvFile, fileFor, inDollars } from "../../../../src/server/csv";

/** Every line of the books of one month, with debit and credit, as an accountant reads them (Web 10.15). */
export const GET = (request: Request) =>
  fileFor(request, async () => {
    const month = new URL(request.url).searchParams.get("month") ?? "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return new Response("Nothing is here.", { status: 404 });
    const file = await ask(getLedger, { query: { month } });
    return csvFile(`books-${month}`, [
      ["Date", "Time", "Entry", "What", "Order", "Account", "Shop", "Debit", "Credit", "Reference"],
      ...file.entries.flatMap((e) =>
        e.lines.map((l) => [
          w.dayAt(e.at, file.timeZone),
          w.time(e.at, file.timeZone),
          e.id,
          w.ENTRIES[e.kind] ?? e.kind,
          e.number,
          w.ACCOUNTS[l.account] ?? l.account,
          l.shop,
          l.cents > 0 ? inDollars(l.cents) : null,
          l.cents < 0 ? inDollars(-l.cents) : null,
          e.ref,
        ]),
      ),
    ]);
  });

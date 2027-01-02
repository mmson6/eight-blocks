import { getEverything } from "@eightblocks/contracts";
import { KEEP_RECEIPTS_YEARS } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import { folderFile } from "../../../../../../src/numbers/folder";
import { ask } from "../../../../../../src/server/api";
import { fileFor } from "../../../../../../src/server/csv";

/** Everything here is theirs, whenever they like, also when they stop selling with us (Web 18.6). */
export async function GET(request: Request, { params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return fileFor(request, async () => {
    const e = await ask(getEverything, { params: { shop: slug } });
    return folderFile({
      name: `${slug}-everything`,
      on: e.on,
      tables: e.tables,
      about: [
        `${e.shop}: all numbers, as they stood on ${w.monthDayYear(e.on)}.`,
        "",
        "Each file is a table that opens in Excel, Numbers, or Google Sheets.",
        "Amounts are in US dollars, weights in pounds, days as year-month-day.",
        `Receipts are pictures and stay on Eight Blocks, under Costs, for ${w.numberWord(KEEP_RECEIPTS_YEARS)} years.`,
      ],
    });
  });
}

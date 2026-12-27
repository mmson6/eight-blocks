import { getYearFolder } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { folderFile } from "../../../../../../src/numbers/folder";
import { ask } from "../../../../../../src/server/api";
import { fileFor } from "../../../../../../src/server/csv";

/** The folder for the accountant, as one file (Web 17.8). */
export async function GET(request: Request, { params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const asked = new URL(request.url).searchParams.get("year") ?? "";
  if (!/^20\d\d$/.test(asked)) return new Response("Which year?", { status: 400 });
  return fileFor(request, async () => {
    const f = await ask(getYearFolder, { params: { shop: slug, year: Number(asked) } });
    return folderFile({
      name: `${slug}-${f.year}`,
      on: f.until,
      tables: f.tables,
      about: [
        `${f.shop}, ${f.year}`,
        `Everything until ${w.monthDayYear(f.until)}.`,
        "",
        "profit-and-loss.csv        Sales, costs, and what was kept, month by month.",
        "                           Beans and bags count when they are sold. Rent and yearly bills count a little every day.",
        "costs-by-kind.csv          What was paid in each month, by kind. This is what left the bank.",
        "costs.csv                  Each payment. “Receipt: yes” means that the picture is on Eight Blocks, under Costs.",
        "sales-by-place.csv         Counter, website, wholesale, and Eight Blocks. All sales are without sales tax.",
        "sales-tax.csv              The returns that were filed, with their confirmation numbers.",
        "on-the-shelf.csv           Green and roasted coffee on the last day, at what it cost.",
        "miles-and-home-office.csv  Only if somebody typed it.",
        "",
        "Amounts are in US dollars. Sales tax, income tax, and the owners’ own pay are no costs and stand only in costs.csv.",
        "Card payments on Eight Blocks: the 1099-K counts what customers paid, before any fee.",
      ],
    });
  });
}

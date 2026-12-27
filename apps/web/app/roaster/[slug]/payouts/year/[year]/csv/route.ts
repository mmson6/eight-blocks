import { getPayoutYear } from "@eightblocks/contracts";
import { YEAR_COLUMNS, yearTotals } from "../../../../../../../src/money/money-words";
import { ask } from "../../../../../../../src/server/api";
import { csvFile, fileFor, inDollars } from "../../../../../../../src/server/csv";

/** The year for the accountant, one line for each month. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string; year: string }> }) {
  const { slug, year } = await params;
  return fileFor(request, async () => {
    const y = await ask(getPayoutYear, { params: { shop: slug, year: Number(year) } });
    const line = (name: string, m: ReturnType<typeof yearTotals>) => [
      name,
      m.orders,
      ...YEAR_COLUMNS.map((c) => inDollars(c.minus ? -m[c.key] : m[c.key])),
    ];
    return csvFile(`${slug}-${y.year}`, [
      ["Month", "Orders", ...YEAR_COLUMNS.map((c) => c.name)],
      ...y.months.map((m) => line(m.month, m)),
      line("Total", yearTotals(y.months)),
    ]);
  });
}

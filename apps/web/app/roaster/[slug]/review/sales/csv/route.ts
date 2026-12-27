import { getSales } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { ask } from "../../../../../../src/server/api";
import { csvFile, fileFor, inDollars } from "../../../../../../src/server/csv";

/** The weeks of the sales page as a file (Web 15.3). */
export const GET = (request: Request, { params }: { readonly params: Promise<{ slug: string }> }) =>
  fileFor(request, async () => {
    const { slug } = await params;
    const weeks = new URL(request.url).searchParams.get("weeks");
    const { page } = await ask(getSales, {
      params: { shop: slug },
      query: { weeks: weeks === "26" || weeks === "52" ? weeks : "13" },
    });
    const places = page?.places.map((p) => p.place) ?? [];
    return csvFile(`sales-${page?.from ?? ""}-${page?.until ?? ""}`, [
      ["Week from", "Until", ...places.map(w.placeName), "All", "A year before", "Complete"],
      ...(page?.rows ?? []).map((r) => [
        r.from,
        r.until,
        ...places.map((p) => inDollars(r.places.find((x) => x.place === p)?.cents ?? 0)),
        inDollars(r.cents),
        r.before === null ? null : inDollars(r.before),
        r.complete ? "yes" : "no",
      ]),
    ]);
  });

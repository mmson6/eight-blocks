import { takeCustomers } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { ask } from "../../../../../src/server/api";
import { csvFile, fileFor } from "../../../../../src/server/csv";

/** Everybody the shop brought (Web 13.1). Whoever came through us is not in it. */
export const GET = (request: Request, { params }: { readonly params: Promise<{ slug: string }> }) =>
  fileFor(request, async () => {
    const { slug } = await params;
    const { customers } = await ask(takeCustomers, { params: { shop: slug } });
    return csvFile(`your-customers-${slug}`, [
      ["Name", "Email", "Came from", "Orders", "Last order", "Usually buys"],
      ...customers.map((c) => [
        c.name,
        c.email,
        w.CAME_FROM[c.cameFrom].replace("You, ", ""),
        c.orders,
        c.lastOn,
        c.usually,
      ]),
    ]);
  });

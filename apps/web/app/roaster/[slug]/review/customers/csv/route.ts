import { listOwnCustomers } from "@eightblocks/contracts";
import { ask } from "../../../../../../src/server/api";
import { csvFile, fileFor, inDollars } from "../../../../../../src/server/csv";

/** Everybody the shop knows by name (Web 15.7). Its own list, so its own file. */
export const GET = (request: Request, { params }: { readonly params: Promise<{ slug: string }> }) =>
  fileFor(request, async () => {
    const { slug } = await params;
    const { people } = await ask(listOwnCustomers, { params: { shop: slug } });
    return csvFile(`customers-${slug}`, [
      ["Name", "Email", "Allowed messages", "First bought", "Last bought", "Orders", "Spent"],
      ...people.map((p) => [
        p.name,
        p.email,
        p.mayWrite ? "yes" : "no",
        p.firstOn,
        p.lastOn,
        p.orders,
        inDollars(p.cents),
      ]),
    ]);
  });

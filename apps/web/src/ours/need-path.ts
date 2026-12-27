import type { OurNeed } from "@eightblocks/contracts";
import { paths } from "../paths";

/** Where the button of one thing leads (Web 10.1). */
export function needPath(n: Pick<OurNeed, "kind" | "ref">): string {
  switch (n.kind) {
    case "batch":
      return paths.admin(`problems/batch/${n.ref}`);
    case "call":
    case "report":
    case "disagreement":
      return paths.admin(`problems/${n.ref}`);
    case "dispute":
      return paths.admin("problems", { show: "disputes" });
    case "boxes":
      return paths.admin("problems/boxes");
    case "books":
      return paths.admin("money");
    case "mistakes":
      return paths.admin("mistakes");
    case "unpaid_invoice":
      return paths.admin("businesses");
    case "late_order":
    case "refund_back":
      return paths.admin(`orders/${n.ref}`);
    case "claim":
    case "page_change":
    case "removal":
      return paths.admin(`listings/${n.ref}`);
    case "suggestion":
      return paths.admin("listings/new", { from: n.ref });
    case "opening":
    case "license":
      return paths.admin(`roasteries/${n.ref}`);
    case "look":
      return paths.admin(`roasteries/${n.ref}/numbers`);
    case "concern":
      return paths.admin(`messages/concern/${n.ref}`);
    case "tax_towns":
      return paths.admin("cities");
  }
}

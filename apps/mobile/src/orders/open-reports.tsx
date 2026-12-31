import type { Order } from "@eightblocks/contracts";
import { Row } from "@eightblocks/phone/kit/rows";
import * as w from "@eightblocks/words";
import { paths } from "../paths";

/** What they told us, and nobody has decided yet. Also after the money went back: "A person calls you today" stays true. */
export const openReports = (o: Order) =>
  o.problems
    .filter((p) => !["approved", "closed", "declined"].includes(p.status))
    .map((p) => (
      <Row
        key={p.id}
        icon="mail"
        title={p.status === "waits_for_photo" ? "We still need a photo" : "We are looking at your report"}
        sub={w.problem(p.kind)}
        to={paths.report(o.number, p.id)}
      />
    ));

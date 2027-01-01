import type { Order } from "@eightblocks/contracts";
import { Row } from "@eightblocks/phone/kit/rows";
import * as w from "@eightblocks/words";
import { paths } from "../paths";

/** What they told us, and nobody has decided yet. */
export const openReports = (o: Order) =>
  o.problems.flatMap((p) => {
    const says = w.openReport(p.state);
    return says
      ? [
          <Row
            key={p.id}
            icon="mail"
            title={says}
            sub={w.problem(p.kind)}
            to={paths.report(o.number, p.id)}
          />,
        ]
      : [];
  });

import type { OurLogPage } from "@eightblocks/contracts";
import { Muted, Table, TextLink } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../../paths";

type LogEntry = OurLogPage["lines"][number];

/** The page on which the thing of this line stands. */
function pageOf({ about: { kind, id, name } }: LogEntry): string | null {
  switch (kind) {
    case "roastery":
      return paths.admin(`roasteries/${id}`);
    case "listing":
      return paths.admin(`listings/${id}`);
    case "order":
      return paths.admin(`orders/${id.replace(/-[A-Z]+$/, "")}`);
    case "dispute":
      return name && paths.admin(`orders/${name}`);
    case "customer":
      return name && paths.admin(`customers/${id}`);
    case "batch":
      return paths.admin(`problems/batch/${id}`);
    case "box":
      return paths.admin("problems/boxes");
    case "plan":
    case "agreement":
    case "terms":
      return paths.admin("fees");
    case "discount":
      return paths.admin("discounts");
    case "market":
    case "tax_rate":
      return paths.admin("cities");
    case "books":
      return paths.admin("money");
    case "switch":
      return paths.admin("switches");
    case "answer":
      return paths.admin("messages/answers");
    default:
      return null;
  }
}

/** Who changed what (Web 10.17). */
export function LogTable({ page: { lines, today, timeZone } }: { readonly page: OurLogPage }) {
  return (
    <Table
      caption="Who changed what"
      columns={[{ name: "When", width: "20%" }, { name: "Who", width: "13%" }, { name: "Change" }]}
      rows={lines.map((line) => {
        const to = pageOf(line);
        const about = w.logAbout(line.about);
        const when = w.lately(line.at, timeZone, today);
        const who = w.firstName(line.by);
        const change = (
          <span key="c" className="t--break">
            {to ? <TextLink to={to}>{about}</TextLink> : about}: {w.didWhat(line)}
            {line.because ? (
              <Muted as="p" size={14}>
                “{line.because}”
              </Muted>
            ) : null}
          </span>
        );
        return {
          key: line.id,
          cells: [when, who, change],
          phone: { title: change, sub: `${when}, ${who}` },
        };
      })}
    />
  );
}

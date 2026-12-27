import type { OurProblemLine, OurProblems, ProblemStand } from "@eightblocks/contracts";
import { ButtonLink, Inline, Muted, Note, Row, Stack, State, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";

export type ProblemList = "open" | "disputes" | "closed";

const TONES: Readonly<Partial<Record<ProblemStand, "bad" | "look">>> = {
  call: "bad",
  decide: "look",
  second_look: "look",
  disagreed: "look",
};
export const problemPath = (id: string): string => paths.admin(`problems/${id}`);

/** Which list, with how much is in it. */
export const ProblemTabs = ({ on, page: p }: { readonly on: ProblemList; readonly page: OurProblems }) => {
  const tab = (show: ProblemList, words: string, count?: number) => (
    <ButtonLink
      key={show}
      look={on === show ? "chosen" : "chip"}
      small
      to={paths.admin("problems", { show: show === "open" ? undefined : show })}
    >
      {words}
      {count ? ` · ${count}` : ""}
    </ButtonLink>
  );
  return (
    <Row gap={10} wrap as="nav" aria-label="Which problems">
      {tab("open", "Open", p.open)}
      {tab("disputes", "Bank disputes", p.disputes)}
      {tab("closed", "Closed")}
    </Row>
  );
};

/** Roasts that are off sale. The red ones have not been told to anybody yet. */
export const StoppedRoasts = ({ page: p }: { readonly page: OurProblems }) =>
  p.stops.length === 0 ? null : (
    <Stack gap={10}>
      {p.stops.map((s) => (
        <Note
          key={s.id}
          kind={s.kind === "safety" && !s.isTold ? "bad" : "look"}
          title={`${s.coffee}, roasted ${w.day(s.roastedOn, p.today)} by ${w.shortShop(s.shop)}`}
          live={false}
        >
          <span>
            {s.kind === "safety" ? "Nobody should drink it. " : "It is not right. "}
            {s.isTold
              ? `${w.count(s.people, "person knows", "people know")}. `
              : "Nobody has told the customers yet. "}
            <Inline to={paths.admin(`problems/batch/${s.id}`)}>Open</Inline>
          </span>
        </Note>
      ))}
    </Stack>
  );

const whatOf = (p: OurProblemLine): string =>
  `${w.problemForUs(p.kind)}${p.nth > 1 ? `, ${w.ordinal(p.nth)} time` : ""}`;

/** Web 10.5 */
export function ProblemTable({ page }: { readonly page: OurProblems }) {
  return (
    <Table
      caption="Problems"
      columns={[
        { name: "Reported", width: "15%" },
        { name: "Customer", width: "12%" },
        { name: "What", width: "21%" },
        { name: "Roastery", width: "14%" },
        { name: "Asked for", width: "14%" },
        { name: "Whose turn", width: "14%" },
        { name: <span className="sr-only">Open</span> },
      ]}
      rows={page.problems.map((p) => {
        const tone = TONES[p.stand];
        const button = p.stand === "decide" || p.stand === "second_look" ? "Decide" : "Open";
        const open = (
          <ButtonLink
            key="o"
            look="second"
            small
            to={problemPath(p.id)}
            label={`${button}: ${p.name}, ${p.number}`}
          >
            {button}
          </ButtonLink>
        );
        // When it is over, the answer to "whose turn" is who paid.
        const stand =
          p.stand === "solved" && p.pays
            ? `${w.PAYERS[p.pays]} paid`
            : (w.PROBLEM_STANDS[p.stand] ?? p.stand);
        return {
          key: p.id,
          cells: [
            w.lately(p.at, page.timeZone, page.today),
            p.name || "No name",
            whatOf(p),
            w.shortShop(p.shop.name),
            w.asksFor(p),
            <State key="s" {...(tone ? { tone } : {})}>
              {stand}
            </State>,
            open,
          ],
          phone: {
            title: whatOf(p),
            sub: `${p.name || "No name"} at ${w.shortShop(p.shop.name)}, ${w.asksFor(p).toLowerCase()}, ${stand.toLowerCase()}`,
            action: open,
          },
        };
      })}
    />
  );
}

export const TheRule = ({ page: { rules } }: { readonly page: OurProblems }) => (
  <Muted size={14}>
    Up to {w.price(rules.autoUpToCents)} the rule decides by itself. From {rules.personFromReports} reports in
    90 days on, a person looks.
  </Muted>
);

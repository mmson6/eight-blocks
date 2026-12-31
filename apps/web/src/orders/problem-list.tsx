import type { Order } from "@eightblocks/contracts";
import { Grid, Icon, Muted, Row, SmallTitle, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { paths } from "../paths";
import { CoffeePhoto } from "../shop/picture";
import { nameOf, Top } from "./top";

interface Line {
  readonly name: string;
  readonly to: string;
}

/** What can be wrong with this order right now. A line that cannot fit is not there. */
export function linesFor(o: Order, item: string | null): { title: string; lines: Line[] }[] {
  const page = (what: string, query: Record<string, string> = {}) =>
    paths.order(o.number, `problem/${what}`, { ...(item ? { item } : {}), ...query });
  const inHand =
    !o.isReplaced &&
    (["roasted", "ready", "shipped", "fulfilled", "expired"].includes(o.status) || o.gotItAt !== null);
  const shipping = o.get === "shipping";
  const groups = [
    {
      title: "The bag",
      lines: inHand
        ? [
            { name: "Wrong coffee or grind", to: page("wrong") },
            { name: "A bag is missing, or too light", to: page("light") },
            { name: "Torn, leaking, or badly closed", to: page("torn_bag") },
            { name: "The roast date is older than promised", to: page("old_date") },
          ]
        : [],
    },
    {
      title: "The coffee itself",
      lines: inHand
        ? [
            { name: "It tastes burnt, stale, or strange", to: page("beans") },
            { name: "I do not like how it tastes", to: page("taste") },
          ]
        : [],
    },
    {
      title: "Getting it",
      // Another bag goes out instead, and what happens to that one is told on its own page.
      lines: o.isReplaced
        ? []
        : shipping
          ? [
              { name: "It has not arrived", to: page("missing") },
              ...(inHand && o.status !== "roasted"
                ? [{ name: "The box was damaged", to: page("damaged_box") }]
                : []),
            ]
          : [{ name: "Something went wrong at the counter", to: page("counter") }],
    },
    {
      title: "Money",
      lines: o.replaces
        ? []
        : [
            {
              name:
                o.money.discountCents > 0
                  ? "Charged twice, or no refund yet"
                  : "Charged twice, no refund yet, or the first-order discount is missing",
              to: page("payment"),
            },
          ],
    },
  ];
  return groups.filter((g) => g.lines.length > 0);
}

const ProblemLine = ({ line, danger }: { readonly line: Line; readonly danger?: boolean }) => (
  <li>
    <Link href={line.to} className={danger ? "problem-line problem-line--danger" : "problem-line"}>
      <span>{line.name}</span>
      <Icon name="next" size={18} />
    </Link>
  </li>
);

/** "What went wrong?" (Web 3.11) */
export function ProblemList({ order: o, item }: { readonly order: Order; readonly item: string | null }) {
  const many = o.items.length > 1;
  const shown = item ? o.items.filter((i) => i.id === item) : o.items;
  const line = (i: Order["items"][number]) => (
    <>
      <CoffeePhoto photo={i.photo} name={i.name} className="problem-photo" />
      <Stack className="grow">
        <Text strong>{i.name}</Text>
        <Muted>
          {i.size}
          {i.quantity > 1 ? ` × ${i.quantity}` : ""}, {w.grind(i.grind)}
        </Muted>
      </Stack>
    </>
  );
  return (
    <Stack gap={[28, 40]}>
      <Top small={nameOf(o)} title="What went wrong?" />
      {many && !item ? (
        <Stack gap={12} as="section">
          <SmallTitle as="h2">Which coffee is it about?</SmallTitle>
          <ul className="problem-lines">
            {o.items.map((i) => (
              <li key={i.id}>
                <Link href={paths.order(o.number, "problem", { item: i.id })} className="problem-line">
                  <Row gap={14} className="grow">
                    {line(i)}
                  </Row>
                  <Icon name="next" size={18} />
                </Link>
              </li>
            ))}
          </ul>
        </Stack>
      ) : (
        shown.map((i) => (
          <Row key={i.id} gap={14}>
            {line(i)}
            {many ? (
              <Link className="link" href={paths.order(o.number, "problem")}>
                Another one
              </Link>
            ) : null}
          </Row>
        ))
      )}
      <Grid cols={[1, 2]} gap={[28, 64]} rowGap={36}>
        {linesFor(o, item)
          .filter((g) => !many || item || g.title === "Getting it" || g.title === "Money")
          .map((g) => (
            <Stack key={g.title} gap={8} as="section">
              <SmallTitle as="h2">{g.title}</SmallTitle>
              <ul className="problem-lines">
                {g.lines.map((l) => (
                  <ProblemLine key={l.name} line={l} />
                ))}
              </ul>
            </Stack>
          ))}
      </Grid>
      <ul className="problem-lines">
        <ProblemLine
          danger
          line={{
            name: "It smells of mold, something is in it, or someone felt ill",
            to: paths.order(o.number, "problem/safety", item ? { item } : {}),
          }}
        />
      </ul>
      <Muted as="p">
        We sort this out, not the roaster. Tell us within {w.count(o.promises.reportDays, "day")} of getting
        your coffee. If it could make someone ill, there is no deadline.
      </Muted>
    </Stack>
  );
}

import type { CustomersOfShop, CustomersToShow } from "@eightblocks/contracts";
import { ButtonLink, Muted, P, Row, Stack, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { ChipLinks } from "../numbers/links";
import { paths } from "../paths";

const SHOWN: readonly (readonly [CustomersToShow, (awayDays: number) => string])[] = [
  ["all", () => "All"],
  ["regulars", () => "Regulars"],
  ["away", (days) => `Not seen in ${days} days`],
  ["yours", () => "Yours"],
  ["ours", () => "From Eight Blocks"],
];
const NONE: Readonly<Record<CustomersToShow, string>> = {
  all: "Nobody has bought here yet. Everybody who does will be on this list.",
  regulars: "Nobody has bought often enough to be a regular yet.",
  away: "Nobody has stayed away that long.",
  yours: "Nobody has come through your code, your link or your list yet.",
  ours: "Everybody so far came through you.",
};

/** Who bought, whoever came most often first (Web 13.1). */
export function CustomerList({
  shop,
  list,
  show,
  from,
}: {
  readonly shop: string;
  readonly list: CustomersOfShop;
  readonly show: CustomersToShow;
  readonly from: number;
}) {
  const to = (query: Record<string, string | undefined>) => paths.shop(shop, "customers", query);
  const kind = show === "all" ? undefined : show;
  return (
    <Stack gap={20}>
      <ChipLinks
        label="Which customers"
        links={SHOWN.map(([value, name]) => ({
          label: `${name(list.awayDays)}, ${list.counts[value]}`,
          to: to({ show: value === "all" ? undefined : value }),
          on: value === show,
        }))}
      />
      {list.customers.length === 0 ? (
        <P>{NONE[show]}</P>
      ) : (
        <Table
          cards
          caption="Customers"
          columns={[
            { name: "Name", width: "15%" },
            { name: "Came from", width: "16%" },
            { name: "Orders", width: "9%", right: true },
            { name: "Last order", width: "11%" },
            { name: "Usually buys", width: "25%" },
            { name: "Contact" },
          ]}
          rows={list.customers.map((c) => ({
            key: c.lastOrder,
            cells: [
              w.shortName(c.name) || "Without a name",
              w.CAME_FROM[c.cameFrom],
              c.orders,
              w.day(c.lastOn, list.today).replace(/^\w{3}, /, ""),
              `${c.usually ?? ""}${c.everyWeeks ? `, ${w.everyWeeks(c.everyWeeks)}` : ""}`,
              c.email ? (
                <a key="mail" className="inline break" href={`mailto:${c.email}`}>
                  {c.email}
                </a>
              ) : (
                <ButtonLink
                  key="write"
                  look="second"
                  small
                  to={paths.shop(shop, `orders/${c.lastOrder}/message`)}
                  label={`Message through us: ${w.shortName(c.name) || "this customer"}`}
                >
                  Message through us
                </ButtonLink>
              ),
            ],
          }))}
        />
      )}
      {from > 0 || list.next !== null ? (
        <Row gap={12} wrap>
          {from > 0 ? (
            <ButtonLink look="second" to={to({ show: kind })}>
              From the beginning
            </ButtonLink>
          ) : null}
          {list.next !== null ? (
            <ButtonLink look="second" to={to({ show: kind, from: String(list.next) })}>
              Show more
            </ButtonLink>
          ) : null}
        </Row>
      ) : null}
      <Muted as="p" size={14}>
        A regular has bought on {list.regularFrom} days or more. Whoever came through us writes and answers
        here, and we pass it on.
      </Muted>
    </Stack>
  );
}

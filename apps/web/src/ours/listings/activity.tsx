import type { ListingActivity } from "@eightblocks/contracts";
import { ButtonLink, Muted, Row, Stack, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../../paths";
import { listingPath } from "./path";

export type Days = "30" | "90" | "all";
const NAMES: Readonly<Record<Days, string>> = { "30": "Last 30 days", "90": "90 days", all: "All time" };

export const DaysChips = ({ on }: { readonly on: Days }) => (
  <Row gap={10} wrap as="nav" aria-label="How far back">
    {(["30", "90", "all"] as const).map((d) => (
      <ButtonLink
        key={d}
        look={on === d ? "chosen" : "chip"}
        small
        to={paths.admin("activity", { days: d === "30" ? undefined : d })}
      >
        {NAMES[d]}
      </ButtonLink>
    ))}
  </Row>
);

/** The number with a bar behind it, against the longest one of the column. */
const Bar = ({ n, most }: { readonly n: number; readonly most: number }) => (
  <span className="n-bar">
    <span aria-hidden="true">
      <span style={{ width: `${most > 0 ? Math.round((n / most) * 100) : 0}%` }} />
    </span>
    {n}
  </span>
);

type Lead = ListingActivity["listings"][number];
const lastWords = (l: Lead, today: string): string =>
  l.claimedOn
    ? l.claimedOn === today
      ? "Claimed it today"
      : `Claimed it ${w.monthDay(l.claimedOn)}`
    : w.contactedWhen(l.lastContact, w.monthDay);

/** Web 10.11. Whoever people ask for stands first, then whoever they look at. */
export function ActivityTable({ page }: { readonly page: ListingActivity }) {
  const most = Math.max(0, ...page.listings.map((l) => l.viewed));
  if (page.listings.length === 0) {
    return <Muted>Everybody in the directory sells here.</Muted>;
  }
  return (
    <Stack gap={16}>
      <Table
        caption="Roasteries that do not sell here"
        columns={[
          { name: "Not joined yet", width: "21%" },
          { name: "Viewed the page", width: "18%" },
          { name: "Went to their site", right: true, width: "10%" },
          { name: "Asked to be told", right: true, width: "10%" },
          { name: "Chose a joined roaster", right: true, width: "12%" },
          { name: "Last contact", width: "15%" },
          { name: <span className="sr-only">What to do</span> },
        ]}
        rows={page.listings.map((l) => {
          // Somebody who said no does not get another email that sells something.
          const action = l.claimedOn ? (
            <ButtonLink key="a" look="second" small to={listingPath(l.slug)} label={`Look at ${l.name}`}>
              Look
            </ButtonLink>
          ) : l.saidNo ? (
            <Muted key="a" size={14}>
              Said no
            </Muted>
          ) : (
            <ButtonLink
              key="a"
              look="second"
              small
              to={paths.admin(`activity/${l.slug}`)}
              label={`Draft email to ${l.name}`}
            >
              Draft email
            </ButtonLink>
          );
          const last = lastWords(l, page.today);
          return {
            key: l.slug,
            cells: [
              l.name,
              <Bar key="b" n={l.viewed} most={most} />,
              String(l.website),
              String(l.asked),
              String(l.nearby),
              <span key="l" title={l.lastContact?.note ?? undefined}>
                {last}
              </span>,
              action,
            ],
            phone: {
              title: l.name,
              sub: `${w.count(l.viewed, "view")}, ${l.website} to their site, ${l.asked} asked. ${last === "Never" ? "No contact yet" : last}`,
              action,
            },
          };
        })}
      />
      <Muted size={14}>
        Each person counts once a day. We keep no names and no addresses of whoever looks. After 13 months
        only the sums stay.
      </Muted>
    </Stack>
  );
}

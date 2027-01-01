import { getOurDay, type OurDay, type OurNeed } from "@eightblocks/contracts";
import {
  ButtonLink,
  Facts,
  Inline,
  Line,
  Lined,
  Lines,
  P,
  SmallTitle,
  Split,
  Stack,
  Tiles,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { OursPage } from "../../src/frames/ours";
import { needPath } from "../../src/ours/need-path";
import { paths } from "../../src/paths";
import { askOurs } from "../../src/server/ours";

export const metadata: Metadata = { title: "Overview" };

const WORKS = { working: "Working", silent: "Does not answer", off: "Off" } as const;

/** Web 10.1 */
export default async function Page() {
  const d = await askOurs(getOurDay, {}, paths.admin());
  return (
    <OursPage on="Overview" title={w.longDay(d.today)}>
      <Tiles
        tiles={[
          { name: "Orders today", value: d.orders.today, sub: `${d.orders.week} in the last 7 days` },
          {
            name: "Coffee sold, 7 days",
            value: w.usd(d.sold.cents),
            sub: `across ${w.count(d.sold.shops, "roastery", "roasteries")}`,
          },
          {
            name: "Our commission, 7 days",
            value: w.usd(d.commission.cents),
            sub:
              d.commission.bps === null ? "Nothing sold yet" : `${w.percentShort(d.commission.bps)} of sales`,
          },
          {
            name: "Late or cancelled",
            value: `${d.late.late + 1} of ${d.late.of}`,
            sub: "Target: under 1 in 20",
          },
        ]}
      />
      <Split width={360} gap={[32, 40]} side={<Running day={d} />}>
        <Stack gap={4}>
          <Title>Needs you</Title>
          <Needs needs={d.needs} now={new Date(d.now)} />
        </Stack>
      </Split>
    </OursPage>
  );
}

function Needs({ needs, now }: { readonly needs: readonly OurNeed[]; readonly now: Date }) {
  if (needs.length === 0) return <P>Nothing waits. A good time to call a roastery.</P>;
  return (
    <Lines label="Needs you">
      {needs.map((n) => {
        const says = w.need(n, now);
        return (
          <Line key={`${n.kind}:${n.ref}`} title={says.title} sub={says.sub}>
            <ButtonLink look="second" small to={needPath(n)} label={`${says.button}: ${says.title}`}>
              {says.button}
            </ButtonLink>
          </Line>
        );
      })}
    </Lines>
  );
}

const Running = ({ day: { running: r, today } }: { readonly day: OurDay }) => (
  <Lined as="section">
    <SmallTitle as="h2">Running</SmallTitle>
    <Facts
      rows={[
        ["Payments", WORKS[r.payments]],
        [
          "Emails",
          r.emails.works === "working"
            ? `${r.emails.sent} sent, ${r.emails.bounced} came back`
            : WORKS[r.emails.works],
        ],
        ["Labels", WORKS[r.labels]],
        ["Calls with a code", WORKS[r.phone]],
        [
          "Our own pages",
          <Inline key="mistakes" to={paths.admin("mistakes")}>
            {r.mistakes === 0 ? "Nothing broke" : `${w.count(r.mistakes, "thing")} broke`}
          </Inline>,
        ],
        [
          r.payouts.on ? `Payouts for ${w.day(r.payouts.day, today)}` : "Payouts",
          r.payouts.on ? `${r.payouts.ready} ready, ${w.usd(r.payouts.cents)}` : "Stopped",
        ],
      ]}
    />
  </Lined>
);

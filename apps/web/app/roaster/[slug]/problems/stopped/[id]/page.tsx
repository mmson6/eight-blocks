import { getShopStop } from "@eightblocks/contracts";
import { Facts, Halves, Inline, Muted, Note, Stack, TextLink, Tiles, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import type { ProblemParams } from "../../../../../../src/server/shop-problem";
import { seesMoney, workFor } from "../../../../../../src/server/work";
import { ReopenBatch } from "../../../../../../src/work/buttons";
import { StopSteps } from "../../../../../../src/work/stop-steps";

export const metadata: Metadata = { title: "A stopped batch" };

/** Who has read it, what they chose, what is left to do (Web 14.4). */
export default async function Page({ params }: ProblemParams) {
  const { slug, id } = await params;
  const page = `problems/stopped/${id}`;
  const [work, stop] = await Promise.all([
    workFor(slug, page),
    askForPage(getShopStop, { params: { shop: slug, id } }, paths.shop(slug, page)),
  ]);
  const at = (moment: string) => w.dayAndTime(moment, work.timeZone, work.today);
  const cafes = new Set(stop.cafes.map((c) => c.company)).size;
  const who = w.list([
    ...(stop.people > 0 ? [w.count(stop.people, "person", "people")] : []),
    ...(cafes > 0 ? [w.count(cafes, "business", "businesses")] : []),
  ]);
  const by = { roastery: "You", us: "We did", rule: "A report of a customer" }[stop.stoppedBy];
  return (
    <ShopPage
      work={work}
      on="Problems"
      back="problems"
      title={who === "" ? "It is off sale" : stop.toldAt ? `${who} told` : `We write to ${who}`}
      sub={`${stop.coffee}, roasted ${w.day(stop.roastedOn, work.today)}. Stopped ${at(stop.stoppedAt)}.`}
    >
      {stop.reopenedAt ? (
        <Note kind="calm" title="This coffee is on sale again">
          <span>
            Since {at(stop.reopenedAt)}.{" "}
            {stop.toldAt ? "Whoever was told gets the new bag or the money all the same. " : ""}
            <Inline to={paths.shop(slug, "coffees")}>Type how many bags are on your shelf</Inline>
          </span>
        </Note>
      ) : stop.kind === "safety" ? (
        <Note kind="bad" title="Nobody should drink it" live={false}>
          <span>
            We call you today. Only we can open this coffee again, once we know what happened. The health
            department should hear of it too, and we help with that.
          </span>
        </Note>
      ) : null}
      {stop.boxes.length > 0 ? (
        <Note
          kind="bad"
          live={false}
          title={stop.boxes.length === 1 ? "A box with it is packed" : "Boxes with it are packed"}
        >
          {stop.boxes.map((b) => (
            <span key={b.number}>
              <Inline to={paths.shop(slug, `orders/${b.number}`)}>{b.name}</Inline>:{" "}
              {w.goesOn(w.packedBefore(b.why))}.
            </span>
          ))}
        </Note>
      ) : null}
      {stop.cafes.length > 0 && !stop.reopenedAt ? (
        <Note kind="look" live={false} title="Call them first: they pour it all day">
          {stop.cafes.map((c) => (
            <span key={c.number} style={{ display: "block" }}>
              <Inline to={paths.shop(slug, `wholesale/orders/${c.number}`)}>{c.company}</Inline>
              {c.phone ? (
                <>
                  , <Inline to={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>{w.phoneNumber(c.phone)}</Inline>
                </>
              ) : null}
            </span>
          ))}
        </Note>
      ) : null}
      {stop.people > 0 ? (
        <Tiles
          tiles={[
            {
              name: "Read it",
              value: `${stop.read} of ${stop.people}`,
              sub: stop.read < stop.people ? "We write again tomorrow" : "Everybody knows",
            },
            { name: "Want a new bag", value: String(stop.newBags), sub: "In your next roast" },
            {
              name: "Want their money",
              value: String(stop.refunds),
              sub: stop.refundCents ? `${w.usd(stop.refundCents)} refunded` : "Nothing refunded yet",
            },
            {
              name: "No answer yet",
              value: String(stop.undecided),
              sub:
                stop.undecided > 0 && stop.chooseBy
                  ? `${stop.undecided === 1 ? "Gets" : "Get"} a refund on ${w.monthDay(stop.chooseBy)}`
                  : "Nobody waits",
            },
          ]}
        />
      ) : null}
      <Halves>
        <StopSteps shop={slug} stop={stop} today={work.today} timeZone={work.timeZone} name={work.name} />
        <Stack gap={[8, 12]} as="section">
          <Title>What happened</Title>
          <Facts
            rows={[
              ["Batch", `${stop.coffee}, ${w.day(stop.roastedOn, work.today)}`],
              ["Noticed by", by],
              [
                "Reports before that",
                stop.reportsBefore === 0 ? "None" : w.count(stop.reportsBefore, "report"),
              ],
              stop.message === null
                ? ["People read", "Nothing yet. We call you first, and then we write to them"]
                : ["We told people", `“${stop.message}”`],
            ]}
            sentences
          />
          <Muted as="p">
            Weigh each batch, and one that loses too much shows the same hour.
            {seesMoney(work)
              ? " Switch on the alert “a batch lost more than usual”, and next time you know before the first bag is sold."
              : null}
          </Muted>
          {seesMoney(work) ? (
            <div>
              <TextLink to={paths.shop(slug, "review/alerts")}>Alerts</TextLink>
            </div>
          ) : null}
        </Stack>
      </Halves>
      {stop.reopenedAt || stop.kind === "safety" ? null : (
        <div>
          <ReopenBatch shop={slug} id={stop.id} />
        </div>
      )}
    </ShopPage>
  );
}

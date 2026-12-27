import { type GreenOrderPage, getGreenOrder } from "@eightblocks/contracts";
import {
  ButtonLink,
  Facts,
  Muted,
  Note,
  Panel,
  Row,
  SmallTitle,
  Split,
  Stack,
  Table,
  Text,
  TextLink,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../../src/frames/shop";
import { BagsOfOrder, IOrderedIt, OrderMail } from "../../../../../../src/numbers/order-green";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Order green coffee" };

const PAY = {
  on_order: "When you order",
  on_arrival: "When it arrives",
  net_15: "15 days after it arrives",
  net_30: "30 days after it arrives",
} as const;

/** Why so many, in the words of somebody who has to pay for them. */
function why(p: GreenOrderPage): string {
  const [one] = p.lines;
  if (!one) return "";
  if (p.lines.length > 1) {
    return `Each number covers ${w.numberWord(p.coverWeeks)} weeks and the days to spare. Ordered together, they come on one truck.`;
  }
  const spare = one.safetyDays > 0 ? ` and the ${w.count(one.safetyDays, "spare day")}` : "";
  const suggested = w.numberWord(one.suggested);
  const start = one.aWeekLb > 0 ? `You use ${one.aWeekLb} lb a week. ` : "";
  if (one.bags !== one.suggested) {
    return `${start}We would order ${suggested}. ${
      one.lastsUntil
        ? `${w.sentence(w.numberWord(one.bags))} ${one.bags === 1 ? "lasts" : "last"} until ${w.monthDay(one.lastsUntil)}.`
        : ""
    }`;
  }
  return `${start}${w.sentence(suggested)} ${one.bags === 1 ? "bag covers" : "bags cover"} ${w.numberWord(p.coverWeeks)} weeks${spare}.${
    one.oneLess
      ? ` ${w.sentence(w.numberWord(one.bags - 1))} would run out on ${w.monthDay(one.oneLess)}${p.supplier ? `, and ${p.supplier.name} needs ${w.count(p.supplier.leadDays, "day")} again` : ""}.`
      : ""
  }`;
}

/** One order to one importer, with the text for the email (Web 16.5). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ lot?: string; supplier?: string; bags?: string }>;
}) {
  const { slug } = await params;
  const { lot, supplier, bags } = await searchParams;
  const work = await workFor(slug, "ahead/green/order");
  only(seesMoney(work));
  if (!lot && !supplier) redirect(paths.shop(slug, "ahead/green"));
  const query = { ...(lot ? { lot } : {}), ...(supplier ? { supplier } : {}), ...(bags ? { bags } : {}) };
  const p = await askForPage(
    getGreenOrder,
    { params: { shop: slug }, query },
    paths.shop(slug, "ahead/green/order", query),
  );
  const [one] = p.lines;
  const many = p.lines.length > 1;
  const tight = p.bank !== null && p.bank.lowest < p.bank.floor;
  const sum = <strong key="sum">{w.usd(p.cents)}</strong>;
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      back="ahead/green"
      title={p.title}
      sub={p.supplier?.name ?? "You have not told us yet who sells it to you."}
    >
      <Split
        width={360}
        gap={[32, 56]}
        side={
          <Stack gap={16}>
            <Panel>
              <Stack gap={14}>
                <SmallTitle>
                  {many
                    ? "Why so many?"
                    : `Why ${w.count(one?.bags ?? 1, "bag").replace(/^\d+/, w.numberWord(one?.bags ?? 1))}?`}
                </SmallTitle>
                <Muted>{why(p)}</Muted>
                <BagsOfOrder
                  shop={slug}
                  lot={lot ?? one?.lotId ?? ""}
                  lines={p.lines.map((l) => ({ lotId: l.lotId, word: l.word, bags: l.bags }))}
                />
              </Stack>
            </Panel>
            <Panel>
              <Stack gap={8}>
                <SmallTitle>Can you afford it?</SmallTitle>
                <Muted>
                  {p.bank === null
                    ? "Type what is in the bank, and this page says if the order fits."
                    : tight
                      ? `It gets tight. Your lowest day is ${w.monthDay(p.bank.lowestOn)}, with ${w.whole(p.bank.lowest)}, and you never want less than ${w.whole(p.bank.floor)}. This order is already in that number.`
                      : `Yes. Your lowest day is ${w.monthDay(p.bank.lowestOn)}, with ${w.whole(p.bank.lowest)}. This order is already in that number.`}
                </Muted>
                <Row>
                  <TextLink to={paths.shop(slug, "ahead/cash")}>Cash plan</TextLink>
                </Row>
              </Stack>
            </Panel>
            {leads(work) ? (
              <IOrderedIt
                shop={slug}
                lines={p.lines.map((l) => ({ lotId: l.lotId, word: l.word, bags: l.bags }))}
                arrives={p.arrives}
              />
            ) : null}
          </Stack>
        }
      >
        <Stack gap={[24, 32]}>
          {p.isOrdered ? (
            <Note title="Some of it is on its way already">
              <span>
                You told us that you ordered it. The pounds that are on the way are counted in everything on
                this page.
              </span>
              <span>
                <ButtonLink look="second" small to={paths.shop(slug, "ahead/green")}>
                  See what is on its way
                </ButtonLink>
              </span>
            </Note>
          ) : null}
          {many ? (
            <Table
              caption="What to order"
              columns={[
                { name: "Green", width: "34%" },
                { name: "Bags", right: true },
                { name: "Pounds", right: true },
                { name: "A pound", right: true },
                { name: "Together", right: true },
              ]}
              rows={p.lines.map((l) => ({
                key: l.lotId,
                cells: [
                  l.name,
                  l.bags,
                  `${l.pounds} lb`,
                  l.centsPerLb === null ? "" : w.usd(l.centsPerLb),
                  w.usd(l.cents),
                ],
                phone: {
                  title: l.name,
                  sub: `${w.count(l.bags, "bag")}, ${l.pounds} lb${l.lastsUntil ? `, until ${w.monthDay(l.lastsUntil)}` : ""}`,
                  value: w.usd(l.cents),
                },
              }))}
              foot={["Together", p.lines.reduce((n, l) => n + l.bags, 0), "", "", w.usd(p.cents)]}
            />
          ) : null}
          <Facts
            rows={[
              ["From", p.supplier?.name ?? "Not set yet"],
              !many &&
                one !== undefined && [
                  "How much",
                  `${w.count(one.bags, "bag")} of ${one.bagLb} lb, ${one.pounds} lb`,
                ],
              !many &&
                one !== undefined && [
                  "Price",
                  one.centsPerLb === null
                    ? "Nobody typed one yet"
                    : `${w.usd(one.centsPerLb)} a pound, delivered`,
                ],
              !many && ["Together", sum],
              [
                "Order by",
                p.by <= work.today ? (
                  <Text key="by" strong>
                    Today
                  </Text>
                ) : (
                  w.day(p.by, work.today)
                ),
              ],
              ["Arrives", `About ${w.day(p.arrives, work.today)}`],
              !many &&
                one?.lastsUntil != null && ["Then it lasts until", `About ${w.monthDay(one.lastsUntil)}`],
              p.supplier !== null && ["You pay", PAY[p.supplier.payWhen]],
            ]}
          />
          <OrderMail
            key={p.mail.text}
            to={p.supplier?.email ?? null}
            name={p.supplier?.name ?? "your importer"}
            subject={p.mail.subject}
            text={p.mail.text}
          />
        </Stack>
      </Split>
    </ShopPage>
  );
}

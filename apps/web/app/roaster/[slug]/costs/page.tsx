import { type CostsPage, getCosts, type OfADollar } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Halves,
  HBars,
  Icon,
  Inline,
  KEEP,
  Legend,
  Line,
  Lines,
  Muted,
  Note,
  OUT,
  P,
  Row,
  SegBar,
  Stack,
  State,
  Table,
  Text,
  TextLink,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { Turn } from "../../../../src/numbers/turn";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Where the money went" };

const inText = (kind: string): string => {
  const name = w.costName(kind);
  return name.charAt(0).toLowerCase() + name.slice(1);
};
const PARTS = [
  { key: "kept", name: "Stays with you", color: KEEP },
  { key: "beans", name: "Beans", color: OUT[0] },
  { key: "bag", name: "Bags, fees, postage", color: OUT[1] },
  { key: "shop", name: "The shop and repairs", color: OUT[2] },
] as const;

/** What was paid against a usual month, in one sentence. */
function difference(p: CostsPage): string | null {
  if (p.usual === null || !p.isOver) return null;
  const more = p.total - p.usual;
  if (Math.abs(more) < 5000) return "About as much as in a usual month.";
  const why = p.stands.filter((s) => Math.sign(s.cents) === Math.sign(more)).slice(0, 2);
  return `${w.whole(Math.abs(more))} ${more > 0 ? "more" : "less"} than usual.${
    why.length > 0 ? ` Most of it: ${why.map((s) => inText(s.category)).join(", ")}.` : ""
  }`;
}

function OfEachDollar({
  now,
  before,
  greenUp,
  shop,
}: {
  readonly now: OfADollar;
  readonly before: OfADollar | null;
  readonly greenUp: number | null;
  readonly shop: string;
}) {
  const bar = (d: OfADollar) => {
    const name = `${w.monthName(`${d.month}-01`)} ${d.month.slice(0, 4)}`;
    return (
      <Stack key={d.month} gap={6}>
        <Muted size={14}>{name}</Muted>
        {d.kept < 0 ? (
          <Text>In this month more went out than came in.</Text>
        ) : (
          <SegBar
            label={`Of each dollar in ${name}`}
            height={34}
            width={496}
            of="of sales"
            parts={PARTS.map((x) => ({
              name: x.name,
              value: d[x.key],
              text: `${d[x.key]}¢`,
              color: x.color,
            }))}
          />
        )}
      </Stack>
    );
  };
  const same = before !== null && Math.abs(now.shopCents / Math.max(1, before.shopCents) - 1) < 0.03;
  const once = now.oneOffs > 0 ? ", with what you paid once in it" : "";
  return (
    <Halves>
      <Stack gap={[14, 18]}>
        <Stack gap={2}>
          <Title>Of every dollar you took in</Title>
          {before ? (
            <Muted>
              This {w.monthName(`${now.month}-01`)} and last {w.monthName(`${now.month}-01`)}
            </Muted>
          ) : null}
        </Stack>
        {bar(now)}
        {before ? bar(before) : null}
        <Legend items={PARTS.map((x) => ({ name: x.name, color: x.color }))} />
      </Stack>
      <Stack gap={12}>
        <Title>What to take from it</Title>
        <P>
          {before === null
            ? `The shop takes ${now.shop}¢ of each dollar${once}. The more you sell, the less of it each bag has to carry.`
            : now.shop < before.shop
              ? `A year ago the shop took ${before.shop}¢ of each dollar. Now it takes ${now.shop}¢${once}.${same ? " Its costs did not change. You sell more, so each bag carries less of them." : ""}`
              : now.shop > before.shop
                ? `A year ago the shop took ${before.shop}¢ of each dollar. Now it takes ${now.shop}¢${once}.${same ? " Its costs did not change, so you sold less than a year ago." : " The shop costs more than a year ago."}`
                : `The shop takes ${now.shop}¢ of each dollar, the same as a year ago.`}
        </P>
        <P>
          Beans take {now.beans}¢ of each dollar.
          {greenUp !== null && greenUp > 0
            ? ` If green goes up by 10%, you keep about ${w.whole(greenUp)} less a week.`
            : ""}
        </P>
        <Row>
          <TextLink to={paths.shop(shop, "ahead/what-if")}>Try it in “What if”</TextLink>
        </Row>
      </Stack>
    </Halves>
  );
}

/** What was paid in a month, and what is usual (Web 17.1). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ month?: string }>;
}) {
  const { slug } = await params;
  const { month } = await searchParams;
  const work = await workFor(slug, "costs");
  only(seesMoney(work));
  const p = await askForPage(
    getCosts,
    { params: { shop: slug }, query: month && /^\d{4}-\d\d$/.test(month) ? { month } : {} },
    paths.shop(slug, "costs", { month }),
  );
  const name = w.monthName(`${p.month}-01`, work.today);
  const changes = leads(work);
  const to = (page: string, query: Readonly<Record<string, string>> = {}) => paths.shop(slug, page, query);
  const turn = (at: string | null) => (at === null ? null : to("costs", { month: at }));
  const note = difference(p);
  return (
    <ShopPage
      work={work}
      on="Costs"
      tab="costs"
      title={
        p.total === 0
          ? `Nothing paid in ${name}${p.isOver ? "" : " yet"}`
          : `You paid ${w.whole(p.total)} in ${name}${p.isOver ? "" : " so far"}`
      }
      sub="Everything you paid for, and what it was for"
      actions={
        <>
          <Turn way="back" label="The month before" to={turn(p.older)} />
          <Turn way="next" label="The month after" to={turn(p.newer)} />
          {changes ? (
            <>
              <ButtonLink look="second" small to={to("costs/receipt")}>
                <Icon name="cam" size={18} />
                Photo of a receipt
              </ButtonLink>
              <ButtonLink small to={to("costs/add")}>
                <Icon name="plus" size={18} />
                Add a cost
              </ButtonLink>
            </>
          ) : null}
        </>
      }
    >
      <Stack gap={[44, 68]}>
        {p.bankWaits > 0 ? (
          <Note
            kind="look"
            live={false}
            title={`${w.sentence(w.numberWord(p.bankWaits))} ${p.bankWaits === 1 ? "payment" : "payments"} from your bank`}
          >
            <span>
              {changes
                ? "Say once what each payee is for. "
                : "The owner has not said yet what they were for. "}
              <Inline to={to("costs/bank")}>{changes ? "What was this for?" : "Look at them"}</Inline>
            </span>
          </Note>
        ) : null}
        {p.waiting.length > 0 ? (
          <Stack gap={12} as="section">
            <Title>
              {p.waiting.length === 1
                ? "One receipt waits for you"
                : `${w.sentence(w.numberWord(p.waiting.length))} receipts wait for you`}
            </Title>
            <Lines label="Receipts that wait">
              {p.waiting.map((r) => (
                <Line
                  key={r.id}
                  title={r.from ?? "A receipt we could not read"}
                  sub={`${r.cameBy === "email" ? "Came by email" : "Sent"} ${w.when(r.on, work.today)}`}
                  {...(r.cents === null ? {} : { value: w.usd(r.cents) })}
                >
                  <ButtonLink
                    look="second"
                    small
                    to={to(`costs/receipts/${r.id}`)}
                    label={`Look at the receipt${r.from ? ` of ${r.from}` : ""}`}
                  >
                    Look
                  </ButtonLink>
                </Line>
              ))}
            </Lines>
          </Stack>
        ) : null}
        {p.kinds.length > 0 ? (
          <ChartBox
            title={
              p.usual === null ? `What you paid in ${name}` : `What you paid in ${name}, and what is usual`
            }
            sub={p.usual === null ? undefined : "The dark mark is your average of six months"}
            note={note}
            table={
              <Table
                caption={`What you paid in ${name}`}
                columns={[
                  { name: "For", width: "40%" },
                  { name, right: true },
                  { name: "Usual", right: true },
                  { name: "Difference", right: true },
                ]}
                rows={p.kinds.map((k) => ({
                  key: k.category,
                  cells: [
                    w.costName(k.category),
                    w.usd(k.cents),
                    k.usual === null ? "" : w.usd(k.usual),
                    k.usual === null
                      ? ""
                      : `${k.cents >= k.usual ? "+" : "−"}${w.whole(Math.abs(k.cents - k.usual))}`,
                  ],
                }))}
              />
            }
          >
            <HBars
              label={`What you paid in ${name}`}
              nameWidth={250}
              rows={p.kinds.map((k) => ({
                name: w.costName(k.category),
                value: k.cents,
                text: w.whole(k.cents),
                color: OUT[1],
                ...(k.usual === null ? {} : { usual: k.usual, usualText: w.whole(k.usual) }),
              }))}
            />
          </ChartBox>
        ) : (
          <P style={{ maxWidth: 640 }}>
            {p.isOver
              ? "Nobody typed a payment in this month. Card fees, commission, and postage come from your sales by themselves."
              : "Type what you paid, or take a photo of each receipt. Then this page says where the money went, and the bank plan gets better with every bill."}
          </P>
        )}
        {p.dollar ? (
          <OfEachDollar now={p.dollar.now} before={p.dollar.before} greenUp={p.greenUp} shop={slug} />
        ) : null}
        {p.payments.length > 0 ? (
          <Stack gap={[8, 12]} as="section">
            <Row between wrap align="baseline" gap={16}>
              <Title>Payments in {name}</Title>
              <Muted>
                {p.withoutReceipt === 0
                  ? "Every one has its receipt"
                  : `${p.withoutReceipt} ${p.withoutReceipt === 1 ? "has" : "have"} no receipt`}
              </Muted>
            </Row>
            <Table
              caption={`Payments in ${name}`}
              columns={[
                { name: "When", width: "12%" },
                { name: "Paid to", width: "36%" },
                { name: "For" },
                { name: "Receipt" },
                { name: "Amount", right: true },
              ]}
              rows={p.payments.map((x) => {
                const who = changes ? (
                  <Inline key="inline" to={to("costs/add", { id: x.id })}>
                    {x.paidTo}
                  </Inline>
                ) : (
                  x.paidTo
                );
                const receipt = x.receiptId ? (
                  <Inline key="inline" to={to(`costs/receipts/${x.receiptId}`)}>
                    Receipt<span className="sr-only"> of {x.paidTo}</span>
                  </Inline>
                ) : changes ? (
                  <Inline key="inline" to={to("costs/receipt", { cost: x.id })}>
                    Add a receipt<span className="sr-only"> for {x.paidTo}</span>
                  </Inline>
                ) : (
                  <State key="state">None</State>
                );
                return {
                  key: x.id,
                  cells: [
                    w.monthDay(x.on),
                    <Stack key="who" gap={0}>
                      <span>{who}</span>
                      {x.note ? <Muted size={14}>{x.note}</Muted> : null}
                    </Stack>,
                    w.costName(x.category),
                    receipt,
                    w.usd(x.cents),
                  ],
                  phone: {
                    title: who,
                    sub: `${w.monthDay(x.on)}, ${inText(x.category)}`,
                    value: w.usd(x.cents),
                    under: receipt,
                  },
                };
              })}
            />
            <Muted>
              Card fees, commission, and postage are counted from your sales. You do not type them.
            </Muted>
          </Stack>
        ) : null}
        {p.planned.length > 0 ? (
          <Stack gap={12} as="section">
            <Title>Still to come</Title>
            <Lines label="Payments still to come">
              {p.planned.map((x) => (
                <Line
                  key={x.id}
                  title={x.paidTo}
                  sub={`${w.day(x.on, work.today)}, ${inText(x.category)}`}
                  value={w.usd(x.cents)}
                >
                  {changes ? (
                    <ButtonLink
                      look="second"
                      small
                      to={to("costs/add", { id: x.id })}
                      label={`Edit ${x.paidTo}`}
                    >
                      Edit
                    </ButtonLink>
                  ) : null}
                </Line>
              ))}
            </Lines>
          </Stack>
        ) : null}
        {p.kinds.length > 0 ? (
          <Stack gap={10} as="section">
            <Title>This is what left the bank</Title>
            <P style={{ maxWidth: 820 }}>
              What {name} cost you is on the month page.
              {p.greenOnShelf
                ? ` The green you bought on ${w.monthDay(p.greenOnShelf)} is still on the shelf, so it does not count before you sell it.`
                : ""}{" "}
              Rent counts a little every day
              {p.oneOff
                ? `, and what you paid once (${p.oneOff.charAt(0).toLowerCase()}${p.oneOff.slice(1)}) counted in the week you paid it`
                : ", and a repair in the week you pay it"}
              .
            </P>
            <Row>
              <TextLink to={to("review/how")}>When does a payment count?</TextLink>
            </Row>
          </Stack>
        ) : null}
      </Stack>
    </ShopPage>
  );
}

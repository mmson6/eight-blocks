import { type AnswerOf, getPayouts, type PayoutLine } from "@eightblocks/contracts";
import { isPayoutMoving } from "@eightblocks/core/live";
import {
  Amount,
  ButtonLink,
  Grid,
  Icon,
  IconButton,
  Inline,
  Lined,
  Muted,
  Note,
  Panel,
  Row,
  Stack,
  Table,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { arrives, less, stands, taxTime } from "../../../../src/money/money-words";
import { SendAgain } from "../../../../src/money/send-again";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { only, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Payouts" };

type Payouts = AnswerOf<typeof getPayouts>;

/** What was paid, what is on its way, and what comes next (Web 9.1). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ before?: string }>;
}) {
  const { slug } = await params;
  const { before } = await searchParams;
  const work = await workFor(slug, "payouts");
  only(work.can.numbers);
  const older = before && /^\d{4}-\d\d-\d\d$/.test(before) ? before : undefined;
  const p = await askForPage(
    getPayouts,
    { params: { shop: slug }, query: { before: older } },
    paths.shop(slug, "payouts"),
  );
  const { today } = work;
  const [newest] = p.payouts;
  const last = p.payouts.at(-1);
  const owner = work.can.owner;
  const businesses = p.payouts.some((x) => x.businessesCents !== 0);
  const other = p.payouts.some((x) => x.otherCents !== 0);
  const account = p.bankLast4 ? `the account ending ${p.bankLast4}` : "your bank";
  const open = (x: PayoutLine) => paths.shop(slug, `payouts/${x.id}`);
  return (
    <ShopPage work={work} on="Payouts" title="Payouts">
      <Stack gap={28}>
        {older ? null : (
          <>
            {newest?.state.is === "failed" ? (
              <Note kind="bad" title={`Your bank sent ${w.usd(newest.cents)} back`}>
                <span>
                  {newest.state.bankSays ? `It says: “${newest.state.bankSays}” ` : ""}
                  The money is safe and waits for you.
                </span>
                {owner ? (
                  <Row gap={10} wrap>
                    <ButtonLink look="second" small to={paths.shop(slug, "open/bank")}>
                      Change the bank
                    </ButtonLink>
                    <SendAgain shop={slug} id={newest.id} />
                  </Row>
                ) : (
                  <span>An owner can change the bank.</span>
                )}
              </Note>
            ) : null}
            {p.bankReady ? null : (
              <Note kind="look" title="No bank is connected yet">
                <span>
                  {p.next.cents > 0
                    ? `${w.usd(p.next.cents)} waits here for you.`
                    : "Your money waits here until there is one."}
                </span>
                {owner ? <Inline to={paths.shop(slug, "open/bank")}>Connect your bank</Inline> : null}
              </Note>
            )}
            <Grid cols={[1, 2]} gap={16} className="money-cards">
              {newest && isPayoutMoving(newest.state) ? (
                <Panel>
                  <Stack gap={4}>
                    <Text size={14} strong tone="accent">
                      On its way
                    </Text>
                    <Amount size={36}>{w.usd(newest.cents)}</Amount>
                    <Text size={15}>
                      Arrives {arrives(newest.arrivesOn, today)}, in {account}
                    </Text>
                  </Stack>
                </Panel>
              ) : null}
              <Lined>
                <Next next={p.next} today={today} />
              </Lined>
            </Grid>
          </>
        )}
        {p.payouts.length === 0 ? (
          <Muted as="p" size={16}>
            {older
              ? "Nothing before that."
              : "Your first payout stands here on the Wednesday after somebody has their coffee."}
          </Muted>
        ) : (
          <Table
            caption="Every week"
            columns={[
              { name: "Week", width: "17%" },
              { name: "Orders", right: true },
              { name: "Coffee sold", right: true },
              { name: "Commission", right: true },
              { name: "Card fees", right: true },
              ...(businesses ? [{ name: "Businesses", right: true }] : []),
              ...(other ? [{ name: "Other", right: true }] : []),
              { name: "To your bank", right: true },
              { name: <span className="sr-only">Open</span>, width: "14%" },
            ]}
            rows={p.payouts.map((x) => ({
              key: x.id,
              cells: [
                w.days(x.from, x.until),
                x.orders,
                w.usd(x.coffeeCents),
                less(x.commissionCents),
                less(x.cardFeesCents),
                ...(businesses ? [w.usd(x.businessesCents)] : []),
                ...(other ? [w.usd(x.otherCents)] : []),
                w.usd(x.cents),
                <ButtonLink
                  key="open"
                  look="second"
                  small
                  to={open(x)}
                  label={`Open ${w.days(x.from, x.until)}`}
                >
                  Open
                </ButtonLink>,
              ],
              phone: {
                title: w.days(x.from, x.until),
                sub: w.sentence(w.payoutFor(x)),
                value: w.usd(x.cents),
                under: stands(x, today),
                action: (
                  <IconButton key="open" icon="next" label={`Open ${w.days(x.from, x.until)}`} to={open(x)} />
                ),
              },
            }))}
          />
        )}
        {p.more && last ? (
          <div>
            <ButtonLink look="second" small to={paths.shop(slug, "payouts", { before: last.from })}>
              Older weeks
            </ButtonLink>
          </div>
        ) : null}
        {older ? null : <TaxLine slug={slug} payouts={p} today={today} />}
        <ForTheAccountant slug={slug} years={p.years} />
      </Stack>
    </ShopPage>
  );
}

function Next({ next, today }: { readonly next: Payouts["next"]; readonly today: string }) {
  const waiting =
    next.waiting > 0
      ? `${w.sentence(w.count(next.waiting, "order"))} ${next.waiting === 1 ? "counts once it is" : "count once they are"} picked up or delivered.`
      : "";
  if (next.cents < 0) {
    return (
      <Stack gap={4}>
        <Muted size={14}>Comes off your next payout</Muted>
        <Amount size={36}>{w.usd(next.cents)}</Amount>
        <Muted as="p">
          A refund for a mistake came after your last payout. You never have to pay it in. {waiting}
        </Muted>
      </Stack>
    );
  }
  return (
    <Stack gap={4}>
      <Muted size={14}>Next, on {w.day(next.on, today)}</Muted>
      <Amount size={36}>{w.usd(next.cents)}</Amount>
      <Muted as="p">So far. {waiting}</Muted>
    </Stack>
  );
}

/** The sales tax that customers paid is theirs to send on, so it comes on its own. */
function TaxLine({
  slug,
  payouts,
  today,
}: {
  readonly slug: string;
  readonly payouts: Payouts;
  readonly today: string;
}) {
  const { tax } = payouts;
  if (!tax || !payouts.shopFilesTax) return null;
  const there = tax.sentOn <= today;
  return (
    <Note
      kind="calm"
      live={false}
      title={`Sales tax for ${taxTime(tax.from, tax.until, today)}: ${w.usd(tax.cents)}, ${there ? "sent to you" : "arrives"} on ${w.day(tax.sentOn, today)}`}
    >
      <span>
        Customers paid it on top of the coffee. You file it together with your own.{" "}
        <Inline to={paths.shop(slug, "tax")}>It is already in your sheet</Inline>
      </span>
    </Note>
  );
}

function ForTheAccountant({ slug, years }: { readonly slug: string; readonly years: readonly number[] }) {
  if (years.length === 0) return null;
  return (
    <Stack gap={12}>
      <Muted as="p">
        For your accountant: every month of the year, with sales tax and the amount on your 1099-K.
      </Muted>
      {years.map((year) => (
        <Row key={year} gap={10} wrap>
          <Text strong style={{ minWidth: 56 }}>
            {year}
          </Text>
          <ButtonLink
            look="second"
            small
            to={paths.shop(slug, `payouts/year/${year}`)}
            label={`Open ${year}, to print or save as a PDF`}
          >
            <Icon name="print" size={18} />
            Open
          </ButtonLink>
          <a
            className="btn btn--second btn--small"
            href={paths.shop(slug, `payouts/year/${year}/csv`)}
            aria-label={`CSV for ${year}`}
          >
            <Icon name="down" size={18} />
            CSV
          </a>
        </Row>
      ))}
    </Stack>
  );
}

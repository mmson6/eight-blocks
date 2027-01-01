import { getCost, getReceipt } from "@eightblocks/contracts";
import { KEEP_RECEIPTS_YEARS } from "@eightblocks/core/live";
import { ButtonLink, Facts, Muted, Note, P, Row, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { ReceiptPaper } from "../../../../../../src/numbers/receipt-paper";
import { ReceiptAnswers } from "../../../../../../src/numbers/send-receipt";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { only, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Check what we read" };

/** What a computer read from a receipt, and the payment it may belong to (Web 17.3). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string; id: string }>;
  readonly searchParams: Promise<{ cost?: string }>;
}) {
  const { slug, id } = await params;
  const { cost: costId } = await searchParams;
  const work = await workFor(slug, `costs/receipts/${id}`);
  only(work.can.numbers);
  const here = paths.shop(slug, `costs/receipts/${id}`, { cost: costId });
  const [r, asked] = await Promise.all([
    askForPage(getReceipt, { params: { shop: slug, id } }, here),
    costId ? askForPage(getCost, { params: { shop: slug, id: costId } }, here) : null,
  ]);
  const of = r.state.is === "used" ? r.state.of : null;
  const waits = r.state.is === "waiting";
  // Whoever came from a payment has said already where it belongs.
  const match =
    asked && asked.receiptId === null
      ? { id: asked.id, paidTo: asked.paidTo, on: asked.paidOn, cents: asked.cents }
      : r.match;
  const differs = asked !== null && r.cents !== null && r.cents !== asked.cents;
  return (
    <ShopPage
      work={work}
      on="Costs"
      back="costs"
      title={waits ? (r.wasRead ? "Check what we read" : "We could not read it") : "The receipt"}
      sub={
        r.cameBy === "email"
          ? `Came by email${r.from ? ` from ${r.from}` : ""}, ${w.day(r.on, work.today)}`
          : undefined
      }
    >
      <Split width={480} gap={[24, 56]} sideFirst side={<ReceiptPaper url={r.url} isPdf={r.isPdf} />}>
        <Stack gap={18}>
          {waits && match ? (
            <Note title={asked ? "For this payment" : "This looks like a payment you typed"}>
              <span>
                {match.paidTo}, {w.monthDay(match.on)}, {w.usd(match.cents)}, without a receipt.
                {differs ? " We read another amount on the paper, so please look twice." : ""}
              </span>
            </Note>
          ) : null}
          {waits && !r.isReceipt ? (
            <Note kind="look" title="This does not look like a receipt">
              <span>We may be wrong. You can still add it to the costs and type the rest.</span>
            </Note>
          ) : null}
          {waits && r.foreign ? (
            <Note kind="look" title="This is not in dollars">
              <span>
                The paper says{" "}
                {r.foreign.amount === null
                  ? r.foreign.currency
                  : w.inMoneyOf(r.foreign.currency, r.foreign.amount)}
                . When you add it, type how many dollars left your bank.
              </span>
            </Note>
          ) : null}
          {r.wasRead ? (
            <Facts
              rows={[
                ["Paid to", r.paidTo ?? "Not readable"],
                ["Paid on", r.paidOn ? w.monthDayYear(r.paidOn) : "Not readable"],
                [
                  "Amount",
                  r.foreign?.amount
                    ? w.inMoneyOf(r.foreign.currency, r.foreign.amount)
                    : r.cents === null
                      ? "Not readable"
                      : w.usd(r.cents),
                ],
                r.orCents !== null && ["Or", `${w.usd(r.orCents)}. Two sums stand on it`],
                r.category !== null && ["For", w.costName(r.category)],
                ...r.green.map(
                  (g) =>
                    [
                      g.name,
                      `${g.pounds} lb${g.centsPerLb === null ? "" : ` at ${w.usd(g.centsPerLb)} a pound`}`,
                    ] as const,
                ),
              ]}
            />
          ) : waits ? (
            <P>Type the payment yourself. The picture stays with it.</P>
          ) : null}
          {waits ? (
            work.can.manager ? (
              <ReceiptAnswers
                shop={slug}
                id={r.id}
                match={match?.id ?? null}
                green={r.green.length > 0}
                month={(r.paidOn ?? work.today).slice(0, 7)}
              />
            ) : (
              <Muted>It waits for the owner or a manager.</Muted>
            )
          ) : of ? (
            <Stack gap={12}>
              <Muted>
                It belongs to {of.paidTo}, {w.monthDay(of.on)}, {w.usd(of.cents)}.
              </Muted>
              {work.can.manager ? (
                <Row>
                  <ButtonLink look="second" small to={paths.shop(slug, "costs/add", { id: of.id })}>
                    See the payment
                  </ButtonLink>
                </Row>
              ) : null}
            </Stack>
          ) : null}
          <Muted>
            {waits && r.wasRead
              ? "A computer read this from the paper. Look at the amount before you say yes. "
              : ""}
            We keep the picture for {w.numberWord(KEEP_RECEIPTS_YEARS)} years, for the tax office.
          </Muted>
        </Stack>
      </Split>
    </ShopPage>
  );
}

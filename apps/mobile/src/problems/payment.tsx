import { type AnswerOf, getPayments, type Order } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { refundCameBack } from "../orders/words";
import { paths } from "../paths";
import { useReport } from "./use-report";

type Payments = AnswerOf<typeof getPayments>;

/** "Something about the payment": looked up while they wait. */
export function Payment({ order: o }: { readonly order: Order }) {
  const page = useAsk(getPayments, { params: { number: o.number } }, { fresh: 0 });
  if (!page.data)
    return (
      <Page title="We look it up" home={paths.problem(o.number)}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  return <Looked order={o} looked={page.data} />;
}

function Looked({ order: o, looked }: { readonly order: Order; readonly looked: Payments }) {
  const router = useRouter();
  const { busy, wrong, send } = useReport(o);
  const { timeZone: zone, today } = looked;
  const paid = looked.tries.filter((t) => t.paid);
  const held = looked.tries.filter((t) => !t.paid);
  const missing = looked.discounts.find((d) => d.state === "missing");
  const back = looked.refunds.at(-1);
  // The bank has a refund at once and shows it days later.
  const openRefund = back && back.status !== "failed" && back.statementBy >= today ? back : null;
  const at = (m: string) => w.dayAndTime(m, zone, today);
  const title =
    paid.length > 1
      ? "Your card was charged twice"
      : openRefund && held.length === 0 && !missing
        ? `${w.usd(openRefund.amountCents)} is on its way back`
        : missing
          ? `${w.usd(missing.cents)} are missing`
          : "You were charged once";
  return (
    <Page
      title={title}
      sub={`One payment of ${w.usd(looked.totalCents)}${looked.card ? ` on ${looked.card}` : ""}`}
      home={paths.problem(o.number)}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          {missing ? (
            <Button busy={busy} onPress={() => void send({ kind: "discount_missing" })}>
              {`Give me the ${w.usd(missing.cents)}`}
            </Button>
          ) : (
            <Button onPress={() => router.dismissTo(paths.order(o.number))}>That explains it</Button>
          )}
          <Button
            kind="soft"
            busy={busy}
            onPress={() => void send({ kind: back ? "refund_missing" : "charged_twice" })}
          >
            {back
              ? openRefund
                ? "I do not see it"
                : "It is still not there"
              : held.length > 0
                ? "It is still there after 3 days"
                : "Something is still wrong"}
          </Button>
        </>
      }
    >
      <T k="body" tone="soft">
        We looked it up just now.
      </T>
      <Rows>
        {looked.tries.map((t) => (
          <Row
            key={t.at}
            title={at(t.at)}
            sub={
              t.paid
                ? `${w.usd(t.amountCents)}, paid`
                : `${w.usd(t.amountCents)}, not completed. Your bank shows it for up to 3 days, then it disappears`
            }
          />
        ))}
        {looked.refunds.length === 0 ? <Row title="Refunds" sub="None" /> : null}
        {looked.refunds.map((r) => (
          <Row
            key={r.at}
            title={`Refund of ${w.day(w.dayAt(r.at, zone), today)}`}
            sub={
              r.status === "failed"
                ? refundCameBack(r, zone)
                : r.status === "waiting"
                  ? `${w.usd(r.amountCents)}, we are sending it`
                  : `${w.usd(r.amountCents)}, your bank has it. On your statement by ${w.day(r.statementBy, today)}`
            }
          />
        ))}
        {looked.discounts
          .filter((d) => d.cents > 0 || d.state !== "not_first")
          .map((d) => (
            <Row
              key={d.shop}
              title={`${w.usd(d.cents)} off, first order at ${w.shortShop(d.shop)}`}
              sub={
                d.state === "taken_off"
                  ? "Taken off"
                  : d.state === "missing"
                    ? "Missing. Sorry!"
                    : "Not your first order there"
              }
            />
          ))}
      </Rows>
      {held.length > 0 ? (
        <T tone="soft">
          {held.length === 1
            ? "The line “not completed” is a hold. Your bank kept the money ready while a try failed. Nobody took it."
            : "The lines “not completed” are holds. Your bank kept the money ready while the first tries failed. Nobody took it."}
        </T>
      ) : null}
      {back && back.status !== "failed" ? (
        <T tone="soft">Is the card closed? The money still goes to that bank, and they pass it on to you.</T>
      ) : null}
    </Page>
  );
}

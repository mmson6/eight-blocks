import type { WholesaleBillPage, Work } from "@eightblocks/contracts";
import { Money, Muted, Note, Panel, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { BillLines } from "../business/one-bill";
import { less } from "../money/money-words";

import { BillButton } from "./bill-steps";

/** One invoice as the shop sees it: only its own coffee, and what arrives of it. */
export function ShopBill({ work, bill: b }: { readonly work: Work; readonly bill: WholesaleBillPage }) {
  const step = (what: "remind" | "arrived" | "not_arrived", look: "main" | "second" = "second") => (
    <BillButton shop={work.slug} number={b.number} what={what} name={b.company} look={look} />
  );
  const lead = work.can.manager;
  const { state } = b;
  const due = `due ${w.day(b.dueOn, b.today)}`;
  return (
    <Split
      width={340}
      gap={[28, 56]}
      side={
        <Panel>
          {b.payHere ? (
            <Stack gap={10}>
              <SmallTitle as="h2">They pay us, we pay you</SmallTitle>
              {b.gets ? (
                <Money
                  rows={[
                    { label: "Coffee", value: w.usd(b.coffeeCents) },
                    { label: "Our commission", value: less(b.gets.feeCents) },
                    { label: "Card or bank fee", value: less(b.gets.cardFeeCents) },
                    { label: "You get", value: w.usd(b.gets.amountCents), kind: "total" as const },
                  ]}
                />
              ) : (
                <Muted as="p">
                  Your part comes with the payout after they have paid. If they never pay, nothing comes, so
                  tell us when you hear something.
                </Muted>
              )}
              <Muted size={14}>The sales tax is kept apart, like the tax of every order here.</Muted>
            </Stack>
          ) : (
            <Stack gap={12}>
              <SmallTitle as="h2">They pay you</SmallTitle>
              <Muted as="p">
                {b.howToPay ?? "Say how, under “How you supply them”, and it stands on every invoice."}
              </Muted>
              {!lead || state.is === "nothing_left" ? null : state.is === "paid" ? (
                state.with === "outside" ? (
                  step("not_arrived")
                ) : null
              ) : (
                <Stack gap={10}>
                  {step("arrived", "main")}
                  {state.is === "on_its_way" ? step("not_arrived") : null}
                  {b.mayRemind ? step("remind") : null}
                </Stack>
              )}
            </Stack>
          )}
        </Panel>
      }
    >
      <Stack gap={[20, 26]}>
        {state.is === "paid" ? (
          <Note kind="calm" title={`Paid ${w.day(w.dayAt(state.at, b.timeZone), b.today)}`} live={false} />
        ) : state.is === "nothing_left" ? (
          <Note kind="calm" title={w.say(w.BILL, state)} live={false}>
            <span>{w.NOTHING_LEFT}</span>
          </Note>
        ) : state.is === "on_its_way" ? (
          <Note
            kind="info"
            icon="clock"
            title={b.payHere ? "A bank transfer runs" : "They say it is sent"}
            live={false}
          >
            <span>
              {b.payHere
                ? "It takes about four workdays."
                : "Look at your bank or your mail. When it is there, press “It arrived”."}
            </span>
          </Note>
        ) : state.is === "late" ? (
          <Note kind="bad" title={w.lateSays(state)} live={false}>
            <span>
              It was due {w.day(b.dueOn, b.today)}.{" "}
              {b.remindedAt
                ? `The last reminder went out ${w.day(w.dayAt(b.remindedAt, b.timeZone), b.today)}.`
                : "Nobody has reminded them yet."}
            </span>
          </Note>
        ) : (
          <Muted as="p" size={16}>
            {state.is === "grows" ? `It still grows this month, and is ${due}.` : w.sentence(due)}
          </Muted>
        )}
        <BillLines bill={b} today={b.today} withShop={false} />
      </Stack>
    </Split>
  );
}

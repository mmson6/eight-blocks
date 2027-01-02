import { addressWasRight, type Order } from "@eightblocks/contracts";
import { ANSWER_HOURS, placeOf } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Row, type RowProps, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { paths } from "../paths";
import { renewOrders, useAnswer } from "./use-order";
import { zoneOf } from "./words";

type Choice = NonNullable<Order["choice"]>;
type Option = Choice["options"][number];
type Pick = Option | "address_was_right";

/** Something changed after paying, and the customer decides (App 5.22, 5.31, 5.32, 5.33, 5.45). */
export function ChoicePart({ order: o }: { readonly order: Order }) {
  const c = o.choice;
  if (!c) return null;
  if (c.kind === "moved") return <Moved order={o} choice={c} />;
  if (c.kind === "not_ready") return <WaitOrMoney order={o} choice={c} />;
  return <Several key={c.kind} order={o} choice={c} />;
}

/** The shop moved its roast. Saying nothing is a "yes", but only once. */
function Moved({ order: o, choice: c }: { readonly order: Order; readonly choice: Choice }) {
  const { busy, wrong, answer } = useAnswer(o.number);
  const back = w.usd(c.refundCents);
  const until = w.dayAndTime(c.answerBy, zoneOf(o), o.today);
  return (
    <Box gap={12}>
      <Button onPress={() => void answer("new_day")} busy={busy}>
        That works
      </Button>
      <Button
        kind="soft"
        onPress={() =>
          askUser({
            title: "Take your money back?",
            text: `${back} goes ${w.toCard(o.payment.card)} today and arrives in ${w.BANK_TAKES}. The order ends with it.`,
            buttons: [
              { name: "Keep my order", kind: "cancel" },
              { name: `Refund ${back}`, run: () => void answer("refund") },
            ],
          })
        }
      >
        {`Refund ${back} instead`}
      </Button>
      <Wrong>{wrong}</Wrong>
      <T k="note" tone="soft">
        {c.withoutAnswer === "refund"
          ? `We need your yes until ${until}. Without it your money goes back by itself.`
          : `You can still take the refund until ${until}. If the day moves a second time, we need your yes. Without it your money goes back by itself.`}
      </T>
    </Box>
  );
}

/** A day late, and nobody pressed "Ready": wait, or the money. */
function WaitOrMoney({ order: o, choice: c }: { readonly order: Order; readonly choice: Choice }) {
  const { busy, wrong, answer } = useAnswer(o.number);
  const until = w.dayAndTime(c.answerBy, zoneOf(o), o.today);
  return (
    <Box gap={12}>
      {c.options.includes("wait") ? (
        <Button onPress={() => void answer("wait")} busy={busy}>
          I wait for it
        </Button>
      ) : null}
      <Button kind="soft" onPress={() => void answer("refund")} busy={busy}>
        {`All my money back, ${w.usd(c.refundCents)}`}
      </Button>
      <Wrong>{wrong}</Wrong>
      <T k="note" tone="soft">
        {c.withoutAnswer === "refund"
          ? `If we do not hear from you by ${until}, your money goes back by itself.`
          : `If we do not hear from you by ${until}, we wait with you and ask once more.`}
      </T>
    </Box>
  );
}

interface Line {
  readonly value: Pick;
  readonly title: string;
  readonly sub: string;
  readonly icon?: NonNullable<RowProps["icon"]>;
  readonly sign?: NonNullable<RowProps["sign"]>;
}

function Several({ order: o, choice: c }: { readonly order: Order; readonly choice: Choice }) {
  const go = useGo();
  const { busy, wrong, run, answer } = useAnswer(o.number);
  const { lines, button, below } = linesFor(o, c);
  const [picked, setPicked] = useState<Pick | null>(lines[0]?.value ?? null);
  const [isUnknown, setIsUnknown] = useState(false);

  const send = () => {
    if (!picked) return;
    if (picked === "address_was_right")
      return void run(async () => {
        const { right } = await ask(addressWasRight, { params: { number: o.number } });
        setPicked("ship");
        if (right) await renewOrders();
        else setIsUnknown(true);
      });
    // Where to is asked on the next page. If the mail made the mistake, the address stays.
    if (picked === "ship" && !(c.kind === "returned" && c.fault === "carrier"))
      return go(paths.ship(o.number));
    void answer(picked);
  };
  return (
    <Box gap={16}>
      {isUnknown ? (
        <Rows>
          <Row
            icon="info"
            sign="yellow"
            title="USPS does not know this address either"
            sub="Please look at it once more on the next page. Often only the apartment is missing."
          />
        </Rows>
      ) : null}
      <Rows>
        {lines.map(({ value, ...line }) => (
          <Row
            key={value}
            {...line}
            on={picked === value}
            onPress={() => {
              feel.tick();
              setPicked(value);
            }}
          />
        ))}
      </Rows>
      <Wrong>{wrong}</Wrong>
      <Button onPress={send} busy={busy}>
        {button}
      </Button>
      <T k="note" tone="soft">
        {below}
      </T>
    </Box>
  );
}

function linesFor(
  o: Order,
  c: Choice,
): { readonly lines: readonly Line[]; readonly button: string; readonly below: string } {
  const zone = zoneOf(o);
  const { today } = o;
  const shop = w.shortShop(o.shop.name);
  const bags = o.items.reduce((n, i) => n + i.quantity, 0);
  const until = w.dayAndTime(c.answerBy, zone, today);
  const back = w.usd(c.refundCents);
  const card = w.toCard(o.payment.card);
  const only = (lines: readonly Line[]) =>
    lines.filter((x) => x.value === "address_was_right" || c.options.includes(x.value));
  const arrives = c.arrives ? w.days(c.arrives.from, c.arrives.until) : null;
  const orMoneyBack = `If we do not hear from you by ${until}, your money goes back by itself.`;

  switch (c.kind) {
    case "cannot_make": {
      const more = c.swap?.differenceCents ?? 0;
      const next = c.roastOn
        ? [
            w.day(c.roastOn, today),
            o.get === "pickup" && c.pickupFrom
              ? `pick up from ${w.day(w.dayAt(c.pickupFrom, zone), today)}`
              : arrives
                ? `arrives ${arrives}`
                : null,
          ]
            .filter(Boolean)
            .join(", ")
        : "";
      return {
        lines: only([
          {
            value: "next_roast",
            title: "Wait for the next roast",
            sub: c.isPart ? `${next}. The rest waits with it` : next,
          },
          {
            value: "swap",
            title: `Swap for ${c.swap?.name ?? "another coffee"}`,
            sub: `Close in taste. ${
              more > 0
                ? `The ${w.usd(more)} is on us`
                : more < 0
                  ? `You get ${w.usd(-more)} back`
                  : "It costs the same"
            }`,
          },
          { value: "refund", title: `Refund ${back}`, sub: w.BANK_TAKES },
        ]),
        button: "Confirm",
        below: "Whatever you pick, we write to you what happens next.",
      };
    }
    case "returned": {
      const where = o.shop.neighborhood ?? shop;
      const isCarrier = c.fault === "carrier";
      const isBack = placeOf(o.state).is === "came_back";
      const hold = w.count(o.promises.holdDays, "day");
      return {
        lines: only([
          isCarrier
            ? {
                value: "ship",
                title: "Send it again, free",
                sub: "To the same address. It leaves the day it is back",
              }
            : {
                value: "ship",
                title: `Fix the address${o.shipInstead ? `, ${w.usd(o.shipInstead.cents)}` : ""}`,
                sub: "Leaves the day it is back. You pay the postage on the next page",
              },
          {
            value: "pick_up",
            title: `Pick it up in ${where}, free`,
            sub: `Within ${hold}. Say your name at the counter`,
          },
          {
            value: "refund",
            title: `${back} back`,
            sub: `${isCarrier ? "All of it, postage too" : "For the coffee, without the postage"}. ${w.sentence(card)} in ${w.BANK_TAKES}`,
          },
          ...(isCarrier
            ? []
            : [
                {
                  value: "address_was_right" as const,
                  title: "The address was right",
                  sub: "Then it was USPS. We ask them now, and we send it again for free, or you get your money back",
                },
              ]),
        ]),
        button: "Continue",
        below: `No answer ${isBack ? `by ${w.day(w.dayAt(c.answerBy, zone), today)}` : `until ${w.daysLong(ANSWER_HOURS / 24)} after it is back`}? Then ${
          c.withoutAnswer === "refund"
            ? `${back} goes back ${card}`
            : `it waits for you in ${where} for ${hold}`
        }.`,
      };
    }
    case "shop_closed":
      return {
        lines: only([
          {
            value: "pick_up",
            title: "I come another day",
            sub: w.doorLines(o.shop, today).join("; "),
            icon: "clock",
          },
          {
            value: "ship",
            title: "Ship it to me, free",
            sub: arrives ? `Arrives ${arrives}` : `${shop} pays the postage`,
            icon: "truck",
            sign: "brown",
          },
          {
            value: "refund",
            title: "All my money back",
            sub: `${back} ${card}`,
            icon: "card",
            sign: "green",
          },
        ]),
        button: "Send",
        below:
          c.withoutAnswer === "refund" ? orMoneyBack : "You can still change your mind while the bag waits.",
      };
    case "late":
      return {
        lines: only([
          {
            value: "refund",
            title: `${back} back`,
            sub: `All of it, postage too. ${w.sentence(card)} in ${w.BANK_TAKES}`,
          },
          {
            value: "new_bag",
            title: w.sentence(w.newBags(bags)),
            sub: c.roastOn
              ? `${bags === 1 ? "Roasts" : "Roast"} ${w.day(c.roastOn, today)}${arrives ? `, ${bags === 1 ? "arrives" : "arrive"} ${arrives}` : ""}`
              : "From the next roast",
          },
          {
            value: "wait",
            title: "Wait a little longer",
            sub: "Boxes often turn up after a few days. We ask you once more",
          },
        ]),
        button: "Continue",
        below: `If the first box still turns up, it is yours. Nothing to send back.${
          c.withoutAnswer === "refund" ? ` ${orMoneyBack}` : ""
        }`,
      };
    default:
      return { lines: [], button: "Send", below: "" };
  }
}

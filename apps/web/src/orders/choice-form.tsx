"use client";

import { addressWasRight, answerChoice, type Order } from "@eightblocks/contracts";
import { ANSWER_HOURS, placeOf } from "@eightblocks/core/live";
import { Button, Choices, Muted, Note, P, Sheet, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { AtTheDoor } from "./counter";
import { nameOf, Top } from "./top";

type Choice = NonNullable<Order["choice"]>;
type Option = Choice["options"][number];
type Pick = Option | "address_was_right";

function useAnswer(o: Order) {
  const router = useRouter();
  const call = useCall();
  const answer = (option: Option) =>
    call.run(
      async (key) => {
        await askApi(answerChoice, { params: { number: o.number }, body: { option } }, { key });
        router.replace(paths.order(o.number));
        router.refresh();
        window.scrollTo({ top: 0 });
      },
      (error) => {
        if (error.code !== "too_late" && error.code !== "changed_meanwhile") return null;
        router.refresh();
        return "The time for this answer is over. The page shows how it goes on.";
      },
    );
  return { ...call, answer };
}

/** "That works", or the money (Web 3.19). */
export function MovedButtons({
  order: o,
  answer: first,
}: {
  readonly order: Order;
  readonly answer?: string | undefined;
}) {
  const { busy, wrong, answer } = useAnswer(o);
  const [ask, setAsk] = useState(first === "refund");
  if (!o.choice) return null;
  const back = w.usd(o.choice.refundCents);
  return (
    <>
      <Button busy={busy && !ask} onClick={() => answer("new_day")}>
        That works
      </Button>
      <Button look="second" onClick={() => setAsk(true)}>
        Refund {back} instead
      </Button>
      {ask ? (
        <Sheet title="Take your money back?" onClose={() => setAsk(false)}>
          <P>
            {back} goes {w.toCard(o.payment.card)} today and arrives in {w.BANK_TAKES}. The order ends with
            it.
          </P>
          <Wrong>{wrong}</Wrong>
          <Stack gap={10}>
            <Button full busy={busy} onClick={() => answer("refund")}>
              Refund {back}
            </Button>
            <Button full look="second" onClick={() => setAsk(false)}>
              Keep my order
            </Button>
          </Stack>
        </Sheet>
      ) : (
        <Wrong>{wrong}</Wrong>
      )}
    </>
  );
}

/** A day late, and nobody pressed "Ready": wait, or the money (Web 3.43). */
export function WaitButtons({ order: o }: { readonly order: Order }) {
  const { busy, wrong, answer } = useAnswer(o);
  if (!o.choice) return null;
  const until = w.dayAndTime(o.choice.answerBy, o.shop.timeZone, o.today);
  return (
    <>
      {o.choice.options.includes("wait") ? (
        <Button busy={busy} onClick={() => answer("wait")}>
          I wait for it
        </Button>
      ) : null}
      <Button look="second" busy={busy} onClick={() => answer("refund")}>
        All my money back, {w.usd(o.choice.refundCents)}
      </Button>
      <Muted as="p" style={{ flexBasis: "100%" }}>
        {o.choice.withoutAnswer === "refund"
          ? `If we do not hear from you by ${until}, your money goes back by itself.`
          : `If we do not hear from you by ${until}, we wait with you and ask once more.`}
      </Muted>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

/** Something changed after paying, and the customer decides (Web 3.15, 3.20, 3.21, 3.37). */
export function ChoiceForm({
  order: o,
  answer: first,
}: {
  readonly order: Order;
  readonly answer?: string | undefined;
}) {
  const router = useRouter();
  const { busy, wrong, run, answer } = useAnswer(o);
  const [unknown, setUnknown] = useState(false);
  const c = o.choice;
  const page = c && pageFor(o, c);
  const [picked, setPicked] = useState<Pick | null>(
    page?.options.some((x) => x.value === first) ? (first as Pick) : (page?.options[0]?.value ?? null),
  );
  if (!c || !page) return null;

  const go = () => {
    if (!picked) return;
    if (picked === "address_was_right") {
      return run(async () => {
        const { right } = await askApi(addressWasRight, { params: { number: o.number } });
        if (right) {
          setPicked("ship");
          router.refresh();
        } else {
          setUnknown(true);
          setPicked("ship");
        }
      });
    }
    // Where to is asked on the next page. If the mail made the mistake, the address stays.
    if (picked === "ship" && !(c.kind === "returned" && c.fault === "carrier")) {
      return router.push(paths.order(o.number, "ship"));
    }
    return answer(picked);
  };

  return (
    <Stack gap={[24, 40]}>
      <Top small={nameOf(o)} title={page.title}>
        {page.text}
      </Top>
      {c.kind === "shop_closed" ? <AtTheDoor order={o} /> : null}
      {unknown ? (
        <Note kind="look" title="USPS does not know this address either">
          Please look at it once more on the next page. Often only the apartment is missing.
        </Note>
      ) : null}
      <Choices
        name="choice"
        legend="What do you want?"
        hideLegend
        value={picked}
        onChange={setPicked}
        options={page.options}
      />
      <Stack gap={12}>
        <Wrong>{wrong}</Wrong>
        <div>
          <Button busy={busy} full="phone" onClick={go}>
            {page.button}
          </Button>
        </div>
      </Stack>
      <Muted as="p">{page.below}</Muted>
    </Stack>
  );
}

interface ChoicePage {
  readonly title: string;
  readonly text: ReactNode;
  readonly options: readonly {
    readonly value: Pick;
    readonly title: ReactNode;
    readonly detail?: ReactNode;
  }[];
  readonly button: string;
  readonly below: ReactNode;
}

function pageFor(o: Order, c: Choice): ChoicePage | null {
  switch (c.kind) {
    case "cannot_make":
      return nobodyCanMakeIt(o, c);
    case "returned":
      return itCameBack(o, c);
    case "shop_closed":
      return doorWasShut(o, c);
    case "late":
      return itDoesNotCome(o, c);
    default:
      return null;
  }
}

/** Only what the server takes. That the address was right is no choice: then we ask USPS. */
const only = (c: Choice, options: ChoicePage["options"]): ChoicePage["options"] =>
  options.filter((x) => x.value === "address_was_right" || c.options.includes(x.value));
const until = (o: Order, c: Choice): string => w.dayAndTime(c.answerBy, o.shop.timeZone, o.today);
const arrives = (c: Choice, bags = 1): string =>
  c.arrives ? `${bags > 1 ? "arrive" : "arrives"} ${w.days(c.arrives.from, c.arrives.until)}` : "";
const withoutDot = (says: string): string => says.replace(/[.]$/, "");

function nobodyCanMakeIt(o: Order, c: Choice): ChoicePage {
  const { today } = o;
  const day = (moment: string) => w.day(w.dayAt(moment, o.shop.timeZone), today);
  const then =
    o.get === "pickup" && c.pickupFrom
      ? ` Pick up from ${day(c.pickupFrom)}.`
      : c.arrives
        ? ` ${w.sentence(arrives(c))}.`
        : "";
  const next = c.roastOn ? `Roasts ${w.day(c.roastOn, today)}.${then}` : "";
  const more = c.swap?.differenceCents ?? 0;
  const costs =
    more > 0
      ? `The ${w.usd(more)} difference is on us.`
      : more < 0
        ? `You get ${w.usd(-more)} back.`
        : "It costs the same.";
  const isLater = o.roastOn && o.roastOn > today;
  return {
    title:
      o.roastOn && !c.isGone
        ? `Your ${w.list(c.coffees)} ${isLater ? "will miss" : "missed"} ${c.isPart ? "the roast" : w.roastOf(o.roastOn, today)}`
        : `Your ${w.list(c.coffees)} ${c.coffees.length > 1 ? "are" : "is"} not there anymore`,
    text: `${c.shopSays ? `${c.shopSays} ` : ""}We are sorry. Pick what works for you. If we do not hear from you by ${until(o, c)}, ${
      c.isPart
        ? "you get the money for it back, and the rest of your order comes as planned."
        : "we refund you in full."
    }`,
    options: only(c, [
      {
        value: "next_roast",
        title: "Wait for the next roast",
        detail: c.isPart ? `${next} The rest of your order waits with it.` : next,
      },
      {
        value: "swap",
        title: `Swap it for ${c.swap?.name ?? "another coffee"}`,
        detail: `Same roaster, close in taste. ${costs}`,
      },
      {
        value: "refund",
        title: `Refund ${w.usd(c.refundCents)}`,
        detail: `Back ${w.toCard(o.payment.card)} in ${w.BANK_TAKES}.`,
      },
    ]),
    button: "Confirm",
    below: "Whatever you pick, we write to you what happens next.",
  };
}

function itCameBack(o: Order, c: Choice): ChoicePage {
  const shop = w.shortShop(o.shop.name);
  const where = o.shop.neighborhood ?? shop;
  const back = w.usd(c.refundCents);
  const card = w.toCard(o.payment.card);
  const hold = w.count(o.promises.holdDays, "day");
  const isBack = placeOf(o.state).is === "came_back";
  const says = c.note ? `USPS says: ${withoutDot(c.note)}. ` : "";
  const pickUp = {
    value: "pick_up",
    title: `Pick it up in ${where}, free`,
    detail: `Within ${hold}. Say your name at the counter`,
  } as const;
  const money = { value: "refund", title: `${back} back` } as const;
  const then =
    c.withoutAnswer === "refund" ? `${back} goes back ${card}` : `it waits for you in ${where} for ${hold}`;
  const page = {
    title: isBack ? `Your box is back at ${shop}` : "Your box is going back",
    button: "Continue",
    below: `No answer ${isBack ? `by ${w.day(w.dayAt(c.answerBy, o.shop.timeZone), o.today)}` : `until ${w.daysLong(ANSWER_HOURS / 24)} after it is back`}? Then ${then}.`,
  };
  if (c.fault === "carrier")
    return {
      ...page,
      text: `${says}The address was right, so this was USPS and not you. Your coffee is fine.`,
      options: only(c, [
        {
          value: "ship",
          title: "Send it again, free",
          detail: "To the same address. It leaves the day it is back. We pay the postage",
        },
        pickUp,
        { ...money, detail: `All of it, postage too. ${w.sentence(card)} in ${w.BANK_TAKES}` },
      ]),
    };
  return {
    ...page,
    text: `${says}Maybe the apartment number is missing. The box is ${isBack ? "at" : "on its way to"} ${shop}, and your coffee is fine.`,
    options: only(c, [
      {
        value: "ship",
        title: `Fix the address and send it again${o.shipInstead ? `, ${w.usd(o.shipInstead.cents)}` : ""}`,
        detail: "Leaves the day it is back. You pay the postage on the next page",
      },
      pickUp,
      {
        ...money,
        detail: `For the coffee, without the postage. ${w.sentence(card)} in ${w.BANK_TAKES}`,
      },
      {
        value: "address_was_right",
        title: "The address was right",
        detail:
          "Then it was USPS. We ask them now, and we send it again for free, or you get your money back",
      },
    ]),
  };
}

function doorWasShut(o: Order, c: Choice): ChoicePage {
  const shop = w.shortShop(o.shop.name);
  const hold = c.holdUntil ? `, and your bag waits longer, until ${w.day(c.holdUntil, o.today)}` : "";
  return {
    title: "Closed, or not ready?",
    text: `Sorry, this is not on you. We told ${shop} right away${hold}.`,
    options: only(c, [
      { value: "pick_up", title: "I come another day", detail: w.doorLines(o.shop, o.today).join("; ") },
      {
        value: "ship",
        title: "Ship it to me, free",
        detail: `${c.arrives ? `${w.sentence(arrives(c))}. ` : ""}Next you give the address. ${shop} pays the postage`,
      },
      {
        value: "refund",
        title: "All my money back",
        detail: `${w.usd(c.refundCents)} ${w.toCard(o.payment.card)}, in ${w.BANK_TAKES}`,
      },
    ]),
    button: "Send",
    below:
      c.withoutAnswer === "refund"
        ? `If we do not hear from you by ${until(o, c)}, your money goes back by itself.`
        : "You can still change your mind while the bag waits.",
  };
}

function itDoesNotCome(o: Order, c: Choice): ChoicePage {
  const { today, box } = o;
  const bags = w.bagsIn(o.items);
  const place = placeOf(o.state);
  const late = place.is === "late_in_the_mail" ? place : { days: o.promises.lateDays, now: null };
  const seen = box?.newsAt
    ? `USPS last saw it on ${w.day(w.dayAt(box.newsAt, o.shop.timeZone), today)}${box.news ? `: ${withoutDot(box.news)}` : ""}. `
    : "USPS has not told us where it is. ";
  const [title, text] =
    place.is === "goes_back"
      ? [
          `Your box did not get back to ${w.shortShop(o.shop.name)}`,
          "We count it as lost, and you do not have to wait any longer.",
        ]
      : [`Your box is ${w.daysLong(late.days)} late`, w.lateAsk(late.now, today)];
  const silent =
    c.withoutAnswer === "refund"
      ? ` If we do not hear from you by ${until(o, c)}, your money goes back by itself.`
      : "";
  return {
    title: title ?? "",
    text: `${seen}${text}`,
    options: only(c, [
      {
        value: "refund",
        title: `${w.usd(c.refundCents)} back`,
        detail: `All of it, postage too. ${w.sentence(w.toCard(o.payment.card))} in ${w.BANK_TAKES}`,
      },
      {
        value: "new_bag",
        title: w.sentence(w.newBags(bags)),
        detail: c.roastOn
          ? `${bags === 1 ? "Roasts" : "Roast"} ${w.day(c.roastOn, today)}, ${arrives(c, bags)}`
          : "From the next roast",
      },
      {
        value: "wait",
        title: "Wait a little longer",
        detail: "Boxes often turn up after a few days. We ask you once more",
      },
    ]),
    button: "Continue",
    below: `If the first box still turns up, it is yours. Nothing to send back.${silent}`,
  };
}

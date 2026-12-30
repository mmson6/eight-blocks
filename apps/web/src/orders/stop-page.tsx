"use client";

import {
  type AnswerOf,
  chooseAfterStop,
  type getMyStop,
  type Order,
  type Stop,
} from "@eightblocks/contracts";
import { Button, ButtonLink, type Fact, Facts, Inline, Muted, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { toCard } from "./order-words";
import { nameOf, Top } from "./top";

type MyStop = AnswerOf<typeof getMyStop>;
const DOCTOR = (
  <>
    If you do not feel well, or are not sure, call a doctor or Poison Control,{" "}
    <Inline to="tel:+18002221222">1-800-222-1222</Inline>
  </>
);

/** "Please do not drink this one" (Web 3.34), or a roast that only did not turn out right. */
export function MyStopPage({
  order: o,
  stop: s,
  want,
}: {
  readonly order: Order;
  readonly stop: MyStop;
  readonly want?: string | undefined;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const shop = w.shortShop(s.shop.name);
  const safety = s.kind === "safety";
  /** We had said that nobody should drink it, and nothing was wrong. What we promised with it stays. */
  const falseAlarm = safety && s.fineAgain;
  const back = w.usd(s.refundCents);
  const card = toCard(s.card);
  const choose = (option: "new_bag" | "refund") =>
    run(
      async (key) => {
        await askApi(chooseAfterStop, { params: { number: o.number, id: s.id }, body: { option } }, { key });
        router.refresh();
        window.scrollTo({ top: 0 });
      },
      (error) =>
        error.code === "too_late"
          ? "The time for this answer is over. Load the page again to see how it stands."
          : null,
    );
  const bag = s.newBag
    ? `From the roast on ${w.day(s.newBag.roastOn, o.today)}${
        o.get === "pickup"
          ? `, ready ${w.day(w.dayAt(s.newBag.pickupFrom, o.shop.timeZone), o.today)}`
          : s.newBag.arrives
            ? `, arrives ${w.days(s.newBag.arrives.from, s.newBag.arrives.until)}`
            : ""
      }`
    : null;
  const SETTLED = {
    new_bag: "You asked for a new bag. It is on its way",
    refund: `${back} goes back ${card}, in 5 to 10 days`,
    had_money: "You have had it back already, so there is nothing to choose",
    had_new_bag: "You got a new bag for it already, so there is nothing to choose",
  };
  const money = s.choice
    ? SETTLED[s.choice]
    : s.chooseBy
      ? `${back} goes back ${card} on ${w.day(s.chooseBy, o.today)}, postage and all, if you choose nothing else`
      : `${back} goes back ${card}`;
  const inShop = w.neverLeft(o);
  const stays: Fact = ["The bag", "It stays in the shop"];
  const rows: Fact[] = falseAlarm
    ? [inShop ? stays : ["The bag", "You can drink it, if you still have it"], ["Your money", money]]
    : safety && inShop
      ? [stays, ["Your money", money]]
      : safety
        ? [
            ["Your money", money],
            ["The bag", "Close it and throw it away. You do not have to bring it back"],
            ["Already drank some?", <span key="d">{DOCTOR}. Then tell us</span>],
          ]
        : [
            ["Is it safe?", "Yes. It only does not taste the way it should"],
            inShop ? stays : ["The bag", "Keep it, or give it away. Nothing to send back"],
            ["Your money", money],
          ];
  const open = s.choice === null;
  const first = want === "refund" ? "refund" : "new_bag";
  const buttons = [
    s.newBag
      ? { option: "new_bag" as const, label: safety ? "Send me a new one instead" : "A new bag" }
      : null,
    { option: "refund" as const, label: `${back} back` },
  ]
    .flatMap((x) => (x ? [x] : []))
    .sort((a) => (a.option === first ? -1 : 1));
  return (
    <Stack gap={[24, 36]}>
      <Top
        small={`From ${s.shop.name}, your order ${o.number}`}
        title={
          falseAlarm
            ? `Your ${s.coffee} is fine after all`
            : safety
              ? `Please do not drink your ${s.coffee}`
              : `Your ${s.coffee} did not turn out right`
        }
      >
        {falseAlarm
          ? `We looked into the bags roasted on ${w.day(s.roastedOn, o.today)}, and nothing is wrong with them. Sorry for the scare!`
          : safety
            ? `The bag roasted on ${w.day(s.roastedOn, o.today)}. ${s.message} Every other coffee is fine.`
            : `“${s.message}”`}
      </Top>
      <Facts rows={rows} sentences />
      {open && bag && !safety ? <Muted as="p">{bag}.</Muted> : null}
      <Stack gap={12}>
        <Wrong>{wrong}</Wrong>
        <div className="row row--wrap" style={{ gap: 12 }}>
          {open
            ? buttons.map((b, i) => (
                <Button
                  key={b.option}
                  full="phone"
                  busy={busy}
                  {...(i > 0 ? { look: "second" as const } : {})}
                  onClick={() => choose(b.option)}
                >
                  {b.label}
                </Button>
              ))
            : null}
          <ButtonLink to={paths.order(o.number, "talk")} look="second" full="phone">
            I have a question
          </ButtonLink>
        </div>
      </Stack>
      <Muted as="p">
        {s.people === 1
          ? "You are the only one who bought it here."
          : `We wrote to all ${s.people} people who bought it here.`}{" "}
        {safety ? (
          <Inline to={paths.stopped(s.id)}>What everybody can read</Inline>
        ) : (
          `${shop} looks at what went wrong.`
        )}
      </Muted>
    </Stack>
  );
}

/** The same warning, for everybody (Web 3.36). The sign on the shop's door leads here. */
export function PublicStop({ stop: s, today }: { readonly stop: Stop; readonly today: string }) {
  const shop = w.shortShop(s.shop.name);
  const zone = s.shop.timeZone;
  const which = `“${s.coffee}, roasted ${w.day(s.roastedOn, today)}”${s.sizes.length > 0 ? `, ${w.list(s.sizes, "or")}` : ""}`;
  if (s.fineAgain) {
    return (
      <Stack gap={[24, 36]}>
        <Top small={s.shop.name} title="It was a false alarm">
          On {w.day(w.dayAt(s.toldAt, zone), today)} we asked everybody not to drink one coffee of {shop}. We
          looked into it, and nothing is wrong with it.
        </Top>
        <Facts
          sentences
          rows={[
            ["Which bags", which],
            ["If you have one", "You can drink it"],
            ["Bought on Eight Blocks", "What our email promised you stays"],
          ]}
        />
        <div>
          <ButtonLink to={paths.talk} look="second" full="phone">
            Write to us
          </ButtonLink>
        </div>
      </Stack>
    );
  }
  return (
    <Stack gap={[24, 36]}>
      <Top
        small={s.shop.name}
        title={`Do not drink ${s.coffee} from ${w.longDay(s.roastedOn).split(", ")[1]}`}
      >
        Only bags with this roast date. Every other coffee is fine.
      </Top>
      <Facts
        sentences
        rows={[
          ["Look at your bag", which],
          ["Bought on Eight Blocks", "You have an email from us, and your money comes back by itself"],
          [
            "Counter, or a present",
            `Bring the bag, or a photo of the label. ${shop} gives you your money back`,
          ],
          ["Already drank some?", <span key="d">{DOCTOR}</span>],
        ]}
      />
      <div className="row row--wrap" style={{ gap: 12 }}>
        {s.shop.phone ? (
          <ButtonLink to={`tel:${s.shop.phone.replace(/[^\d+]/g, "")}`} full="phone">
            Call {shop}
          </ButtonLink>
        ) : null}
        <ButtonLink to={paths.talk} look="second" full="phone">
          Write to us
        </ButtonLink>
      </div>
      <Muted as="p">
        Posted on {w.dayAndTime(s.toldAt, zone, today)}. It stays at the top of {shop}’s page until{" "}
        {w.monthDay(s.postedUntil)}.
      </Muted>
    </Stack>
  );
}
export { nameOf };

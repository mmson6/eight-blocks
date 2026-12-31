import { type AnswerOf, chooseAfterStop, getMyStop, getStop, type Order } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { now } from "@eightblocks/phone/platform/now";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { Linking } from "react-native";
import { paths } from "../paths";
import { CallForHelp } from "../problems/safety";
import { renewOrders, useOrder } from "./use-order";
import { friendOf, toCard, zoneOf } from "./words";

type MyStop = AnswerOf<typeof getMyStop>;

/** The line on the page of an order that leads here. */
export function stopRow(o: Order, s: Order["stops"][number]) {
  const where = w.whereItStayed(o, s);
  const isDanger = s.kind === "safety" && !s.fineAgain;
  const then = isDanger ? "Read what to do" : "A new bag, or your money back";
  // They still come for the rest of the order.
  const stayed = s.kind === "quality" && where.isInShop && !w.staysInTheShop(o);
  return (
    <Row
      key={s.id}
      icon={isDanger ? "warning" : "info"}
      sign={isDanger ? "red" : "yellow"}
      title={w.stopTitle(s, where)}
      sub={`${stayed ? "It stays in the shop" : `Roasted ${w.day(s.roastedOn, o.today)}`}. ${then}`}
      to={paths.stopped(o.number, s.id)}
    />
  );
}

/** "Please do not drink this one" (App 5.42), or a roast that only did not turn out right. */
export function StoppedScreen() {
  const { number = "", id = "" } = useLocalSearchParams<{ number: string; id: string }>();
  const order = useOrder(number);
  const page = useAsk(getMyStop, { params: { number, id } }, { when: id !== "", keep: true });
  if (!order.data || !page.data)
    return (
      <Page home={paths.order(number)}>
        <Loaded of={order}>{() => <Loaded of={page}>{() => null}</Loaded>}</Loaded>
      </Page>
    );
  return <MyStopPage order={order.data} stop={page.data} again={() => page.refetch()} />;
}

const DRANK =
  "If you do not feel well, or are not sure, call a doctor or Poison Control, 1-800-222-1222. Then tell us";

function MyStopPage({
  order: o,
  stop: s,
  again,
}: {
  readonly order: Order;
  readonly stop: MyStop;
  readonly again: () => Promise<unknown>;
}) {
  const { busy, wrong, run } = usePress();
  const shop = w.shortShop(s.shop.name);
  const isSafety = s.kind === "safety";
  /** We had said that nobody should drink it, and nothing was wrong. What we promised with it stays. */
  const isFalseAlarm = isSafety && s.fineAgain;
  const back = w.usd(s.refundCents);
  const card = toCard(s.card);
  const choose = (option: "new_bag" | "refund") =>
    void run(
      async (key) => {
        await ask(chooseAfterStop, { params: { number: o.number, id: s.id }, body: { option } }, { key });
        feel.done();
        await Promise.all([again(), renewOrders()]);
      },
      (error) =>
        error.code === "too_late"
          ? "The time for this answer is over. Pull the page down to see how it stands."
          : null,
    );
  const bag = s.newBag
    ? `From the roast on ${w.day(s.newBag.roastOn, o.today)}${
        o.get === "pickup"
          ? `, ready ${w.day(w.dayAt(s.newBag.pickupFrom, zoneOf(o)), o.today)}`
          : s.newBag.arrives
            ? `, arrives ${w.days(s.newBag.arrives.from, s.newBag.arrives.until)}`
            : ""
      }`
    : undefined;
  const money: readonly [title: string, sub: string] = s.choice
    ? {
        new_bag: ["You asked for a new bag", "It is on its way"] as const,
        refund: [`${back} goes back ${card}`, "In 5 to 10 days"] as const,
        had_money: ["You have had it back already", "So there is nothing to choose"] as const,
        had_new_bag: ["You got a new bag for it already", "So there is nothing to choose"] as const,
      }[s.choice]
    : s.chooseBy
      ? [
          `${back} goes back ${w.when(s.chooseBy, o.today)}`,
          `${w.sentence(card)}, postage and all, if you choose nothing else`,
        ]
      : [`${back} goes back`, `${w.sentence(card)}. You do not have to do anything`];
  const isOpen = s.choice === null;
  const mine = o.stops.find((x) => x.id === s.id);
  const where = w.whereItStayed(o, { stayed: mine?.stayed ?? false });
  // A set has another name than the coffee in it.
  const bought = mine?.coffee ?? s.coffee;
  const inSet = bought === s.coffee ? "" : `It is about the ${s.coffee} in it. `;
  return (
    <Page
      title={w.stopTitle({ ...s, coffee: bought }, where)}
      sub={`Roasted ${w.day(s.roastedOn, o.today)} by ${shop}`}
      home={paths.order(o.number)}
      onRefresh={again}
    >
      <T k="body" tone="soft">
        {isFalseAlarm
          ? "We looked into these bags, and nothing is wrong with them. Sorry for the scare!"
          : isSafety
            ? `${inSet}${s.message} Every other coffee is fine.`
            : `${inSet}“${s.message}”`}
      </T>
      <Card>
        <Box row gap={14}>
          <Thumb look={s.look} size={52} />
          <Box flex gap={1}>
            <T k="row" w={600}>
              {money[0]}
            </T>
            <T k="rowSub" tone="soft">
              {money[1]}
            </T>
          </Box>
        </Box>
      </Card>
      <Rows>
        <Row title="The bag" sub={w.stoppedBag(s, where)} />
        {isSafety ? (
          isFalseAlarm || where.isInShop ? null : (
            <Row title={where.friend ? "Not feeling well?" : "Already drank some?"} sub={DRANK} />
          )
        ) : (
          <Row title="Is it safe?" sub="Yes. It only does not taste the way it should" />
        )}
      </Rows>
      {isSafety && !isFalseAlarm && !where.isInShop ? <CallForHelp /> : null}
      <Box gap={10}>
        <Wrong>{wrong}</Wrong>
        {isOpen && s.newBag ? (
          <>
            <Button onPress={() => choose("new_bag")} busy={busy}>
              {isSafety ? `Send ${o.gift ? friendOf(o.gift) : "me"} a new one instead` : "A new bag"}
            </Button>
            {bag ? (
              <T k="note" tone="soft" center>
                {bag}
              </T>
            ) : null}
          </>
        ) : null}
        {isOpen && !isSafety ? (
          <Button kind={s.newBag ? "soft" : "main"} onPress={() => choose("refund")} busy={busy}>
            {`${back} back`}
          </Button>
        ) : null}
        <Button kind="soft" to={paths.talk(o.number)}>
          I have a question
        </Button>
      </Box>
      <T k="note" tone="soft">
        {`${s.people === 1 ? "You are the only one who bought it here." : `We wrote to all ${s.people} people who bought it here.`}${isSafety ? "" : ` ${shop} looks at what went wrong.`}`}
      </T>
    </Page>
  );
}

/** The same warning, for everybody (Web 3.36). The sign on the shop's door leads here. */
export function RecallScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const page = useAsk(getStop, { params: { id } }, { when: id !== "" });
  const s = page.data;
  if (!s)
    return (
      <Page home={paths.shop}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  const shop = w.shortShop(s.shop.name);
  const zone = s.shop.timeZone;
  const today = w.dayAt(now().toISOString(), zone);
  const which = `“${s.coffee}, roasted ${w.day(s.roastedOn, today)}”${s.sizes.length > 0 ? `, ${w.list(s.sizes, "or")}` : ""}`;
  const phone = s.shop.phone;
  return (
    <Page
      title={
        s.fineAgain
          ? "It was a false alarm"
          : `Do not drink ${s.coffee} from ${w.longDay(s.roastedOn).split(", ")[1] ?? ""}`
      }
      sub={s.shop.name}
      home={paths.roaster(s.shop.slug)}
    >
      <T k="body" tone="soft">
        {s.fineAgain
          ? `On ${w.day(w.dayAt(s.toldAt, zone), today)} we asked everybody not to drink one coffee of ${shop}. We looked into it, and nothing is wrong with it.`
          : "Only bags with this roast date. Every other coffee is fine."}
      </T>
      {s.fineAgain ? (
        <Rows>
          <Row title="Which bags" sub={which} />
          <Row title="If you have one" sub="You can drink it" />
          <Row title="Bought on Eight Blocks" sub="What our email promised you stays" />
        </Rows>
      ) : (
        <>
          <Rows>
            <Row title="Look at your bag" sub={which} />
            <Row
              title="Bought on Eight Blocks"
              sub="You have an email from us, and your money comes back by itself"
            />
            <Row
              title="Counter, or a present"
              sub={`Bring the bag, or a photo of the label. ${shop} gives you your money back`}
            />
            <Row title="Already drank some?" sub={DRANK} />
          </Rows>
          <CallForHelp />
        </>
      )}
      <Rows>
        {phone && !s.fineAgain ? (
          <Row
            icon="phone"
            title={`Call ${shop}`}
            sub={w.phoneNumber(phone)}
            onPress={() => void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`)}
          />
        ) : null}
        <Row icon="talk" sign="green" title="Write to us" to={paths.contact()} />
      </Rows>
      {s.fineAgain ? null : (
        <T k="note" tone="soft">
          {`Posted on ${w.dayAndTime(s.toldAt, zone, today)}. It stays at the top of ${shop}’s page until ${w.monthDay(s.postedUntil)}.`}
        </T>
      )}
    </Page>
  );
}

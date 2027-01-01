import { fromShelf, hideName, removeTestOrder, roastTestOrder, type ShopOrder } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Card, Row, Rows, Sums } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { Timeline } from "@eightblocks/phone/kit/timeline";
import { askUser } from "@eightblocks/phone/platform/dialog";
import * as w from "@eightblocks/words";
import type { UseQueryResult } from "@tanstack/react-query";
import { Linking } from "react-native";
import { Beside, Pane } from "../kit/pane";
import { Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import type { LineHere } from "../taps/after";
import { calls, useAskedNow, useLeaves } from "../taps/leaves";
import { useTap } from "../taps/use-tap";
import { useToTheShelf } from "./hand";
import { standsAt } from "./stands-at";
import { bagsOf, type Theirs } from "./theirs";

const TITLE_SIZE = { phone: 32, upright: 46, wide: 46 } as const;

/** Everything about one order: where it stands, what was paid, what happened, and what else can be done (3.9, 3.13, 3.16, 3.25, 3.27). */
export function Details({
  theirs: t,
  of,
  line,
}: {
  readonly theirs: Theirs;
  readonly of: UseQueryResult<ShopOrder, Error>;
  readonly line: LineHere | undefined;
}) {
  const shape = useShape();
  const { work } = useShop();
  const o = of.data;
  const placed = o?.placedAt ?? line?.placedAt ?? null;
  const size = TITLE_SIZE[shape];
  return (
    <Pane
      home={paths.orders}
      gap={16}
      long
      head={
        <Box row gap={16} pt={shape === "phone" ? 8 : 0}>
          {t.items[0] ? <Thumb look={t.items[0].look} size={shape === "phone" ? 76 : 104} /> : null}
          <Box flex gap={3}>
            <T
              k="h1"
              style={{ fontSize: size, lineHeight: Math.round(size * 1.12), letterSpacing: -size * 0.03 }}
            >
              {t.called}
            </T>
            <T tone="soft">
              {`${t.number}${placed ? `. Ordered ${w.dayAndTime(placed, work.timeZone, work.today)}` : ""}${o?.isTest ? ". A test" : ""}`}
            </T>
          </Box>
        </Box>
      }
      onRefresh={renewWork}
      footer={o ? <Next order={o} theirs={t} /> : undefined}
      aside={
        o ? (
          <>
            {o.money ? <Receive order={o} money={o.money} /> : null}
            <Customer order={o} />
            <T k="h3">What happened</T>
            <Timeline
              steps={w.shopHistory(o, work.timeZone).map((s) => ({ ...s, detail: s.detail ?? "" }))}
            />
          </>
        ) : undefined
      }
    >
      <Loaded of={of} needs="The rest of this page">
        {(order) => <About order={order} />}
      </Loaded>
    </Pane>
  );
}

function About({ order: o }: { readonly order: ShopOrder }) {
  const { work, seesMoney } = useShop();
  const zone = work.timeZone;
  const first = w.decides(o);
  const isWaiting = ["placed", "scheduled"].includes(o.status);
  const isAsked = useAskedNow().has(o.number);
  return (
    <>
      <Rows inset={62}>
        {standsAt(o, zone).map((l) => (
          <Row
            key={l.title}
            strong
            title={l.title}
            sub={l.sub}
            picture={<Tile icon={l.icon} shade={l.shade ?? "gray"} />}
          />
        ))}
        {o.newTime && o.pickupFrom && o.status !== "ready" && !["fulfilled", "shipped"].includes(o.status) ? (
          <Row
            title={`You told ${first}: ready ${w.dayAndTime(o.pickupFrom, zone, o.today)}`}
            picture={<Tile icon="clock" />}
          />
        ) : null}
      </Rows>
      {o.problems
        .filter((p) => !["closed", "declined"].includes(p.status))
        .map((p) => (
          <Rows key={p.id} inset={62}>
            <Row
              strong
              title={w.PROBLEMS_AT_SHOP[p.kind] ?? w.problem(p.kind)}
              sub={w.problemAtShop(p.status)}
              picture={<Tile icon="warning" shade={p.status === "waits_for_shop" ? "amber" : "gray"} />}
              to={paths.problem(p.id)}
            />
          </Rows>
        ))}
      <Rows inset={84} note={o.without.length > 0 ? w.notInIt(o.without) : undefined}>
        {o.lineItems.map((i) => {
          const item = o.items.find((x) => x.id === i.item);
          const roast = item ? w.fromRoast(o.items, item) : "";
          return (
            <Row
              key={i.item}
              strong
              title={`${i.quantity} × ${i.name}`}
              sub={`${i.size}, ${w.grind(i.grind)}${roast}${i.stopped ? `. ${w.whyStopped(o)}` : ""}`}
              subTone={i.stopped ? "danger" : "soft"}
              picture={<Thumb look={i.look} />}
              {...(seesMoney && !o.replaces ? { end: w.usd(item?.cents ?? 0) } : {})}
            />
          );
        })}
      </Rows>
      {o.gift ? (
        <Rows inset={62}>
          <Row
            strong
            title={`A gift from ${o.gift.from} for ${o.gift.to}`}
            sub={o.gift.note ? `“${o.gift.note}”` : "Put the card in the box, and nothing with a price"}
            picture={<Tile icon="gift" />}
            {...(o.gift.waits ? {} : { to: paths.cards(o.number) })}
          />
        </Rows>
      ) : null}
      <Rows inset={62}>
        {o.isTest || !work.mayWrite ? null : (
          <Row
            title={`Write to ${first}`}
            sub={
              o.talk.length > 0
                ? `${w.count(o.talk.length, "message")}, the last one ${w.when(w.dayAt(o.talk.at(-1)?.at ?? o.now, zone), o.today)}`
                : "We send it, and pass on the answer"
            }
            picture={<Tile icon="talk" />}
            to={paths.write(o.number)}
          />
        )}
        {["cancelled", "refunded", "fulfilled", "shipped"].includes(o.status) ? null : (
          <Row
            title={isWaiting ? "Print the sticker" : "Print the sticker again"}
            picture={<Tile icon="printer" />}
            to={paths.stickers({ order: o.number })}
          />
        )}
        {o.box?.tracking ? (
          <Row
            title="Track it with USPS"
            sub={w.inFours(o.box.tracking)}
            picture={<Tile icon="truck" />}
            leaves
            onPress={() => void Linking.openURL(w.tracking(o.box?.tracking ?? ""))}
          />
        ) : null}
        {o.can.includes("bag_wrong") && o.status !== "fulfilled" ? (
          <Row
            title="Something is wrong with it"
            picture={<Tile icon="warning" />}
            to={paths.wrongBag(o.number)}
          />
        ) : null}
        {o.can.includes("cannot_make") && !isAsked ? (
          <Row
            title="We cannot make it"
            sub={`${first} chooses what happens`}
            picture={<Tile icon="warning" />}
            to={paths.cannotMake(o.number)}
          />
        ) : null}
      </Rows>
      {o.status === "fulfilled" && o.get === "pickup" ? <AfterPickup order={o} first={first} /> : null}
      {o.replaces ? (
        <Rows inset={62}>
          <Row
            title={`A new bag for ${o.replaces}`}
            sub="Nothing to pay. Something was wrong with that one"
            picture={<Tile icon="repeat" />}
            to={paths.order(o.replaces)}
          />
        </Rows>
      ) : null}
      {o.newBags.length > 0 ? (
        <Rows inset={62}>
          {o.newBags.map((n) => (
            <Row
              key={n}
              title="The new bag for it"
              sub={n}
              picture={<Tile icon="repeat" />}
              to={paths.order(n)}
            />
          ))}
        </Rows>
      ) : null}
    </>
  );
}

/** They had it, and something was not right (3.25). */
function AfterPickup({ order: o, first }: { readonly order: ShopOrder; readonly first: string }) {
  const { shop } = useShop();
  const { busy, wrong, run } = useTap();
  const leaves = useLeaves();
  const isAsked = useAskedNow().has(o.number);
  if (o.newBags.length > 0 || isAsked) return null;
  const back = async () => {
    if (await run({ what: "still_here", number: o.number, because: "forgot" }))
      say(`We tell ${first}, and it waits on the shelf again.`);
  };
  const other = () => {
    const params = { shop, number: o.number };
    leaves.run({
      shop,
      says: `We ask ${first}`,
      number: o.number,
      asks: true,
      calls: [
        calls("atCounter", { params, body: { what: "still_here", because: "somebody_else" } }),
        calls("atCounter", { params, body: { what: "none_left", item: null, because: "not_found" } }),
      ],
    });
  };
  return (
    <>
      <T k="h3">Not right after all?</T>
      <Wrong>{wrong ?? leaves.wrong}</Wrong>
      <Rows inset={62}>
        {o.can.includes("still_here") ? (
          <Row
            title="The bag is still here"
            sub={`${first} forgot it. We tell ${first}, and it goes back on the shelf`}
            picture={<Tile icon="box" />}
            busy={busy}
            onPress={() => void back()}
          />
        ) : null}
        {o.can.includes("bag_wrong") ? (
          <Row
            title="The bag is not right"
            sub="Wrong grind, wrong coffee, torn"
            picture={<Tile icon="warning" />}
            to={paths.wrongBag(o.number)}
          />
        ) : null}
        {o.can.includes("still_here") && o.can.includes("bag_wrong") ? (
          <Row
            title="Somebody else got it"
            sub={`Then ${first} chooses: the next roast, another coffee, or the money`}
            picture={<Tile icon="people" />}
            onPress={() =>
              askUser({
                title: `Did somebody else get ${first}’s bag?`,
                text: `We ask ${first} what to do. You pay for the new bag, or give the money back.`,
                buttons: [
                  { name: "Not now", kind: "cancel" },
                  { name: "Ask them", run: () => void other() },
                ],
              })
            }
          />
        ) : null}
        <Row
          title={`${first} does not like it`}
          sub={`${first} can say so in the app. It costs you nothing`}
          picture={<Tile icon="talk" />}
        />
        <Row
          title={`${first} needs a receipt`}
          sub="It is in the email, and in the app"
          picture={<Tile icon="receipt" />}
        />
      </Rows>
    </>
  );
}

/** The one thing to do with it from here. */
function Next({ order: o, theirs: t }: { readonly order: ShopOrder; readonly theirs: Theirs }) {
  const { shop } = useShop();
  const { busy, wrong, run } = usePress();
  const leaves = useLeaves();
  const ready = useTap();
  const toTheShelf = useToTheShelf();
  const can = (step: ShopOrder["can"][number]) => o.can.includes(step);
  const params = { shop, number: o.number };
  const isOne = bagsOf(t.items) === 1;
  const isPhone = useShape() === "phone";
  const roast = () =>
    run(async () => {
      await ask(roastTestOrder, { params });
      await renewWork();
    });
  const remove = () =>
    run(async () => {
      await ask(removeTestOrder, { params });
      await renewWork();
      toTheShelf();
    });
  const shelf = () =>
    run(
      async () => {
        await ask(fromShelf, { params });
        await renewWork();
        say(o.get === "pickup" ? `${t.first} need not wait for the roast.` : "It goes out from the shelf.");
      },
      (error) =>
        error.details.why === "batch_stopped"
          ? `What you have there is from the roast that was stopped, so ${t.first} waits for the next one.`
          : null,
    );
  const damaged = () =>
    leaves.run({
      shop,
      says: `We write to ${w.decides(o)}`,
      number: o.number,
      calls: [calls("boxDamaged", { params })],
      // New ones, or the money if nobody knows the right address.
      left: () => say("Thank you. It costs you nothing."),
    });
  const isBack = o.box?.status === "returned" && o.status === "roasted";
  const buttons = [
    can("roast_test") ? (
      <Button key="roast" large busy={busy} onPress={roast}>
        It is roasted
      </Button>
    ) : null,
    can("hand_over") ? (
      <Button
        key="hand"
        large
        // Nobody has said that it is roasted. They may have it all the same.
        kind={["placed", "scheduled"].includes(o.status) ? "soft" : "main"}
        to={paths.orderFound(o.number)}
      >
        {o.status === "expired" ? `${t.first} came after all` : "Hand over"}
      </Button>
    ) : null,
    can("mark_ready") ? (
      <Button
        key="ready"
        large
        kind={can("hand_over") ? "soft" : "main"}
        busy={ready.busy}
        onPress={() => void ready.run({ what: "ready", numbers: [o.number] })}
      >
        {`${isBack ? (isOne ? "The bag is fine. " : "The bags are fine. ") : ""}${isOne ? "It is" : "They are"} on the shelf`}
      </Button>
    ) : null,
    can("print_label") ? (
      <Button key="label" large to={paths.box(o.number)}>
        {o.asks?.chosen === "ship" ? "Print the new label" : "Print the label"}
      </Button>
    ) : null,
    can("from_shelf") ? (
      <Button key="shelf" large kind="soft" busy={busy} onPress={shelf}>
        I have one on the shelf
      </Button>
    ) : null,
    isBack && o.asks?.chosen === null ? (
      <Button
        key="fine"
        large
        onPress={() => {
          say(`Keep it here. We tell you what ${w.decides(o)} chooses.`);
          toTheShelf();
        }}
      >
        {isOne ? "The bag is fine" : "The bags are fine"}
      </Button>
    ) : null,
    isBack ? (
      <Button key="damaged" large kind="soft" busy={busy} onPress={damaged}>
        {isOne ? "The bag is damaged" : "The bags are damaged"}
      </Button>
    ) : null,
    o.isTest ? (
      <Button key="remove" kind="plain" busy={busy} onPress={remove}>
        Remove the test order
      </Button>
    ) : null,
  ].filter((b) => b !== null);
  const says = ready.wrong ?? wrong;
  if (buttons.length === 0 && !says) return null;
  const all = [says ? <Wrong key="wrong">{says}</Wrong> : null, ...buttons];
  return isPhone ? all : <Beside>{all}</Beside>;
}

function Receive({
  order: o,
  money: m,
}: {
  readonly order: ShopOrder;
  readonly money: NonNullable<ShopOrder["money"]>;
}) {
  const minus = (cents: number) => w.usd(cents === 0 ? 0 : -cents);
  const fee =
    m.because === "own"
      ? "Eight Blocks, 0%, your customer"
      : `Eight Blocks, ${w.percent(m.commissionBps)} of a ${m.because === "first" ? "first" : "repeat"} order`;
  const lines =
    m.because === "new_bag"
      ? [
          ...(m.receiveCents + m.labelCents !== 0
            ? [
                {
                  name: m.receiveCents > 0 ? "We buy the bag from you" : "Our commission comes back",
                  amount: w.usd(m.receiveCents + m.labelCents),
                },
              ]
            : []),
          ...(m.labelCents !== 0 ? [{ name: "Label", amount: minus(m.labelCents) }] : []),
        ]
      : [
          { name: "Coffee", amount: w.usd(m.coffeeCents) },
          { name: fee, amount: minus(m.commissionCents) },
          { name: "Card", amount: minus(m.cardFeeCents) },
          ...(m.labelCents !== 0 ? [{ name: "Label, free shipping", amount: minus(m.labelCents) }] : []),
          ...(m.backCents !== 0 ? [{ name: "Went back to the customer", amount: minus(m.backCents) }] : []),
        ];
  return (
    <Card gap={8}>
      <Box row wrap spread="between" gap={10} style={{ rowGap: 0 }}>
        <T w={600}>{o.isTest ? "You would receive" : m.receiveCents < 0 ? "It costs you" : "You receive"}</T>
        <T w={500} sums style={{ fontSize: 26, lineHeight: 32 }}>
          {w.usd(Math.abs(m.receiveCents))}
        </T>
      </Box>
      <Sums lines={lines} />
      {m.oursCents > 0 ? (
        <T k="note" tone="soft">
          {`${w.firstName(o.customer.name)} paid ${w.usd(m.oursCents)} less. That is on us, not you.`}
        </T>
      ) : null}
      {m.paidOn && !o.isTest && m.receiveCents > 0 ? (
        <T k="note" tone="soft">
          {`${["fulfilled", "expired", "refunded"].includes(o.status) ? "With" : "Probably with"} the payout on ${w.day(m.paidOn, o.today)}.`}
        </T>
      ) : null}
    </Card>
  );
}

function Customer({ order: o }: { readonly order: ShopOrder }) {
  const { shop } = useShop();
  const { busy, wrong, run } = usePress();
  if (o.isTest) return null;
  const hide = () =>
    run(async () => {
      await ask(hideName, { params: { shop, number: o.number } });
      await renewWork();
      say(`${o.number} stands there now.`);
    });
  return (
    <>
      <Rows inset={62}>
        <Row
          title={`${o.customer.name}, ${o.customer.isNew ? "new" : "came before"}`}
          sub={
            o.customer.email ??
            (o.customer.broughtBy === "platform"
              ? "We brought them, so we keep their address"
              : "Your own customer")
          }
          picture={<Tile icon="person" />}
        />
        {o.typedName ? (
          <Row
            title={`They write it ${o.typedName}`}
            sub={`On the bag stands ${w.shortName(o.called)}, so that everybody can read it`}
            picture={<Tile icon="tag" />}
          />
        ) : null}
        {o.gift || o.called === o.number ? null : (
          <Row
            title="Hide this name"
            sub={`If it is an insult. Then ${o.number} stands on the sticker and here`}
            picture={<Tile icon="tag" />}
            busy={busy}
            onPress={() =>
              askUser({
                title: "Hide this name?",
                text: `It is for an insult. ${o.number} stands on the sticker and on every screen here then, and we look at it.`,
                buttons: [
                  { name: "Not now", kind: "cancel" },
                  { name: "Hide it", run: () => void hide() },
                ],
              })
            }
          />
        )}
      </Rows>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

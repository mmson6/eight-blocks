import {
  answerHere,
  getRoast,
  getShopOrder,
  type ShopOrder,
  type Today,
  type Waiting,
} from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Icon, type IconName } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Round } from "@eightblocks/phone/kit/round";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import * as w from "@eightblocks/words";
import { type ReactNode, use, useEffect } from "react";
import { View } from "react-native";
import { closeKey } from "../counter/closed";
import { keyOf } from "../counter/rules";
import { closeAll, ShownByItself, useSpot } from "../kit/beside";
import { Pane, useSmaller } from "../kit/pane";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { useHere } from "../shop/here";
import { askPulse, beat } from "../shop/pulse";
import { useShop } from "../shop/shop";
import type { LineHere } from "../taps/after";
import { tap } from "../taps/queue";
import { handOver, useTap } from "../taps/use-tap";
import { theirPage } from "../today/stage";
import { useShelf } from "./lists";
import { BagBehind, BagWords, BigName, LineOnField } from "./names";
import { isSamePerson } from "./people";
import { bagsOf, type Theirs, theirsOf, useLeftToUndo } from "./theirs";

export const useHereOf = (numbers: readonly string[]): Waiting | null =>
  useHere().find((h) => h.orders.some((o) => numbers.includes(o.number))) ?? null;
/** Back to the list: on a tablet nothing stands beside it anymore. */
export function useToTheShelf() {
  const go = useGo();
  const spot = useSpot();
  return () => (spot ? closeAll("orders") : go(paths.orders));
}
/** The letter of the shelf: bags stand by the first letter of the name. */
export const letterOf = (name: string): string => (name.trim()[0] ?? "").toUpperCase();
/** Bought a moment ago from the ready bags, and nobody has set it aside: it has no name on it yet, and stands under no letter. */
export function useLoose(): (number: string) => boolean {
  const { pulse } = beat.useNow();
  const { all } = useShelf();
  return (number) =>
    (pulse?.toSetAside.some((b) => b.number === number && !b.keep) ?? false) &&
    all.find((l) => l.number === number)?.here?.what !== "ready";
}
export const WITH_THE_READY = "with the bags that anybody can buy";

/** Whoever works here has seen that somebody waits, so nothing rings anymore. */
export function useSeen(here: Waiting | null): void {
  const { shop } = useShop();
  const isByItself = use(ShownByItself);
  const who = here && !here.seen && !isByItself ? here : null;
  const [id, key] = [who?.id, who && keyOf(who)];
  useEffect(() => {
    if (!id || !key) return;
    closeKey(key);
    ask(answerHere, { params: { shop, id }, body: { answer: "one_minute" } })
      .then(() => askPulse(shop))
      .catch(() => undefined);
  }, [id, key, shop]);
}

interface Told {
  readonly key: string;
  readonly icon: IconName;
  readonly title: string;
  readonly sub?: string;
}
/** What whoever stands behind the counter has to know before anything else. At most two lines, the most important first (3.21). */
function toldAbout(
  o: ShopOrder | undefined,
  line: LineHere | undefined,
  namesakes: readonly string[],
  /** Their code is right, or somebody looks at a photo ID. */
  isKnown: boolean,
): Told[] {
  const first = w.firstName(o?.called ?? line?.called ?? "");
  const items = o?.lineItems ?? line?.items ?? [];
  const stays = w.staysHere(items);
  const all: (Told | false | undefined | null | "")[] = [
    // One bag of it must not leave the shop, whatever else there is to know.
    stays && {
      key: "stopped",
      icon: "warning",
      title: `${stays}.`,
      sub: `${w.whyItStays(items)}. Give them only the rest`,
    },
    namesakes.length > 0 && {
      key: "name",
      icon: "people",
      title: `${w.list(namesakes)} ${namesakes.length === 1 ? "has" : "have"} a bag here, too.`,
      sub: namesakes.includes(o?.called ?? line?.called ?? "") ? "Ask for the code" : "Ask for the last name",
    },
    o?.atBankSince && {
      key: "bank",
      icon: "card",
      title: `${first} asked the bank for the money.`,
      sub: "We answer the bank. You can still hand it over",
    },
    (o?.friend ?? line?.friend) && {
      key: "friend",
      icon: "person",
      title: "Somebody else picks it up.",
      sub: `They say “${o?.called ?? line?.called}” and have the code`,
    },
    o?.needsCode &&
      !isKnown && { key: "code", icon: "qr", title: "Ask for the code.", sub: "You want it each time" },
    o?.asks?.chosen === null && {
      key: "asks",
      icon: "clock",
      title: `We asked ${first} something.`,
      sub: "No answer yet. You can still hand it over",
    },
    o?.emailFails && {
      key: "email",
      icon: "talk",
      title: `Our emails to ${first} bounce.`,
      sub: "Ask for a new address",
    },
    o?.replaces && {
      key: "new",
      icon: "repeat",
      title: `It is a new bag for ${o.replaces}.`,
      sub: "Nothing to pay",
    },
    o &&
      o.without.length > 0 && {
        key: "without",
        icon: "bag",
        title: w.notInIt(o.without),
        sub: `${first} has read it, too`,
      },
    (o?.status ?? line?.status) === "roasted" &&
      line?.here?.what !== "ready" && {
        key: "shelf",
        icon: "orders",
        title: "Nobody has pressed “On the shelf”.",
        sub: "You can still hand it over",
      },
    o?.gift && { key: "gift", icon: "gift", title: `A gift from ${o.gift.from}.`, sub: "No price to them" },
    o?.customer.isNew &&
      o.customer.broughtBy === "platform" && {
        key: "first",
        icon: "people",
        title: `This is ${first}’s first time here.`,
        sub: "We brought them",
      },
  ];
  return all.filter((x): x is Told => Boolean(x)).slice(0, 2);
}

/** "Did they say this name?" One tap, and the bags are theirs (3.4). */
export function HandOver({
  theirs: t,
  order,
  line,
  known,
}: {
  readonly theirs: Theirs;
  readonly order: ShopOrder | undefined;
  readonly line: LineHere | undefined;
  /** How somebody knows that it is them: their code, or a photo ID. null: they say the name. */
  readonly known: Parameters<typeof handOver>[1] | null;
}) {
  const { shop, work } = useShop();
  const { all } = useShelf();
  const here = useHereOf([t.number]);
  const toTheShelf = useToTheShelf();
  const { busy, wrong, run } = useTap();
  const answer = usePress();
  const smaller = useSmaller();
  useSeen(here);
  const goes = w.thatGo(t.items);
  const isRest = goes.length < t.items.length;
  const look = goes[0]?.look;
  const mine = all.find((l) => l.number === t.number);
  const namesakes = all
    .filter((l) => l.number !== t.number && w.firstName(l.called) === t.first)
    .filter((l) => (mine ? !isSamePerson(l, mine) : l.called !== t.called))
    .map((l) => l.called);
  const told = toldAbout(order, line, known ? [] : namesakes, known !== null);
  const isLoose = useLoose()(t.number);
  const needsCode = (order?.needsCode ?? false) && !known;
  const roasted = t.roastedOn ? `Roasted ${w.when(t.roastedOn, work.today)}` : undefined;
  const give = () => void run(handOver([t.number], known ?? { proof: "name" }));
  const notHere = () =>
    answer.run(async () => {
      if (here) {
        await ask(answerHere, { params: { shop, id: here.id }, body: { answer: "not_here" } });
        await askPulse(shop);
      }
      toTheShelf();
    });
  return (
    <Pane
      field={fieldOf(look?.color)}
      home={paths.orders}
      gap={18}
      tall
      behind={<BagBehind items={goes} />}
      right={<Round icon="more" label="More about this order" to={paths.orderMore(t.number)} />}
      footer={
        needsCode ? (
          <Button kind="dark" large to={paths.codeFor(t.number)}>
            Ask for the code
          </Button>
        ) : (
          <Button kind="dark" large busy={busy} onPress={give}>
            {isRest ? "Hand over the rest" : "Hand over"}
          </Button>
        )
      }
      under={
        <Box row gap={8}>
          {here ? (
            <Button kind="pale" {...smaller} busy={answer.busy} onPress={notHere}>
              Not here yet
            </Button>
          ) : null}
          <Button kind="pale" {...smaller} to={paths.wrongBag(t.number)}>
            Something is wrong
          </Button>
        </Box>
      }
    >
      <Box gap={4}>
        <T k="body" w={600} tone="soft">
          {known?.code
            ? "Their code is right for"
            : known
              ? "Does the photo ID say this name?"
              : "Did they say this name?"}
        </T>
        <BigName>{t.called}</BigName>
      </Box>
      <Wrong>{wrong ?? answer.wrong}</Wrong>
      <Box gap={8} style={{ maxWidth: 520 }}>
        {told.map((x) => (
          <LineOnField key={x.key} icon={x.icon} title={x.title} {...(x.sub ? { sub: x.sub } : {})} />
        ))}
      </Box>
      <Box gap={14} style={{ maxWidth: "58%" }}>
        <BagWords items={goes} roasted={roasted} />
        <Box row gap={8}>
          <Icon name="check" size={22} stroke={2.6} />
          <T w={600}>Paid. Nothing to collect.</T>
        </Box>
        <T tone="soft">{`Look ${isLoose ? WITH_THE_READY : `under ${letterOf(t.called)}`}`}</T>
      </Box>
    </Pane>
  );
}

/** They have the coffee. For ten minutes a tap on the wrong name can be taken back (3.5). */
export function Handed({
  theirs,
  at,
  until,
  waits,
}: {
  readonly theirs: readonly Theirs[];
  readonly at: string;
  /** So long it can be taken back. */
  readonly until: number;
  /** There was no signal, so nobody has heard of it yet. */
  readonly waits: boolean;
}) {
  const { work } = useShop();
  const left = useLeftToUndo(until);
  const { busy, wrong, run } = useTap();
  const toTheShelf = useToTheShelf();
  const [t] = theirs;
  const next = useHere().find(
    (h) => h.kind !== "door" && !h.orders.some((o) => theirs.some((x) => x.number === o.number)),
  );
  if (!t) return null;
  const undo = async () => {
    for (const { number } of theirs) if (!(await run({ what: "undo_hand_over", number }))) return;
    say(
      `${t.first}’s ${bagsOf(theirs.flatMap((x) => x.items)) === 1 ? "bag is" : "bags are"} on the shelf again.`,
    );
  };
  return (
    <Pane
      field={fieldOf(t.items[0]?.look.color)}
      home={paths.orders}
      leave="close"
      gap={14}
      tall
      footer={
        next ? (
          <Button kind="dark" large to={theirPage(next)}>
            {`Next: ${next.name}`}
          </Button>
        ) : (
          <Button kind="dark" large onPress={toTheShelf}>
            Done
          </Button>
        )
      }
      under={
        next ? (
          <T k="body" w={600}>
            {`${w.firstName(next.name)} is here, too, since ${w.time(next.since, work.timeZone)}.`}
          </T>
        ) : undefined
      }
    >
      <View style={{ height: 24 }} />
      <Done />
      <BigName most={0.68}>{`${t.first} has the coffee.`}</BigName>
      <T k="body" tone="soft">
        {waits
          ? `${w.time(at, work.timeZone)}. We write to ${t.first} as soon as there is a signal.`
          : `${w.time(at, work.timeZone)}. We wrote to ${t.first}.`}
      </T>
      <Wrong>{wrong}</Wrong>
      {left ? (
        <Button kind="pale" icon="undo" narrow busy={busy} onPress={() => void undo()}>
          {`Undo, ${left} left`}
        </Button>
      ) : null}
    </Pane>
  );
}
function Done() {
  return (
    <Box w={92} h={92} round={46} at="center" spread="center" bg="#15171A">
      <Icon name="check" size={52} color="#FFFFFF" stroke={2.6} />
    </Box>
  );
}

const RED = { field: "#A32119", ink: "#FFFFFF", soft: "#FFE4E1" } as const;
/** One bag of it must not leave the shop, whatever anybody says (3.19). */
export function Stopped({
  theirs: t,
  order: o,
  isBox = false,
}: {
  readonly theirs: Theirs;
  readonly order?: ShopOrder | undefined;
  readonly isBox?: boolean;
}) {
  const { work } = useShop();
  const toTheShelf = useToTheShelf();
  const names = w.list([...new Set(t.items.map((i) => w.shortCoffee(i.name)))]);
  return (
    <Pane
      field={RED}
      home={paths.orders}
      gap={14}
      tall
      footer={
        <Button kind="white" large onPress={toTheShelf}>
          Put it in the back
        </Button>
      }
    >
      <Icon name="warning" size={60} stroke={1.9} />
      <BigName most={0.76}>{isBox ? "Do not send this one." : "Do not hand this one over."}</BigName>
      <T k="body">
        {`${t.roastedOn ? `The ${names} of ${w.day(t.roastedOn, work.today)}` : names} is stopped. ${t.first}’s ${bagsOf(t.items) === 1 ? "bag stays" : "bags stay"} in the shop.`}
      </T>
      <View style={{ flexGrow: 1 }} />
      <LineOnField
        icon="phone"
        title={o ? `${w.wantsForIt(o)}.` : "Whoever ordered it chooses a new bag or the money."}
      />
    </Pane>
  );
}

/** Somebody has just bought a bag that was ready. It is still among those that anybody can buy (3.23). */
function JustSold({
  theirs: t,
  says,
  busy,
  wrong,
  onPress,
  whole = false,
  children,
}: {
  readonly theirs: Theirs;
  /** On the large button. */
  readonly says: string;
  readonly busy: boolean;
  readonly wrong: string | null;
  readonly onPress: () => void;
  /** There is more in this order than what stands here. */
  readonly whole?: boolean;
  readonly children: ReactNode;
}) {
  const { work } = useShop();
  const smaller = useSmaller();
  return (
    <Pane
      field={fieldOf(t.items[0]?.look.color)}
      home={paths.orders}
      gap={18}
      tall
      behind={<BagBehind items={t.items} />}
      footer={
        <Button kind="dark" large busy={busy} onPress={onPress}>
          {says}
        </Button>
      }
      under={
        <Box row gap={8}>
          <Button
            kind="pale"
            {...smaller}
            to={paths.stickers({ order: t.number, items: t.items.map((i) => i.item).join(",") })}
          >
            Print its sticker
          </Button>
          <Button kind="pale" {...smaller} to={paths.wrongBag(t.number, "none")}>
            There are none left
          </Button>
        </Box>
      }
    >
      <Box gap={4}>
        <T k="body" w={600} tone="soft">
          {bagsOf(t.items) === 1 ? "Just sold. Set it aside." : "Just sold. Set them aside."}
        </T>
        <BigName>{t.called}</BigName>
      </Box>
      <Wrong>{wrong}</Wrong>
      <Box gap={14} style={{ maxWidth: "60%" }}>
        <BagWords
          items={t.items}
          roasted={t.roastedOn ? `Roasted ${w.day(t.roastedOn, work.today)}` : undefined}
        />
        <T w={600}>It is with the bags that are for sale.</T>
        {children}
      </Box>
      {whole ? (
        <Box row>
          <Button kind="pale" small narrow to={paths.orderMore(t.number)}>
            See the whole order
          </Button>
        </Box>
      ) : null}
    </Pane>
  );
}

/** The rest of the order is still roasted, or it goes in a box: somebody takes this bag away from the others, and nobody hears anything yet. */
export function Keep({ theirs, line }: { readonly theirs: Theirs; readonly line: Today["toKeep"][number] }) {
  const { shop, work } = useShop();
  const { busy, wrong, run } = useTap();
  const toTheShelf = useToTheShelf();
  const { until, bags } = line.keep;
  const put = async () => {
    const pack = { what: "pack", bags } as const;
    if (!(await run({ ...pack, packed: true }))) return;
    say({
      text: until
        ? `Kept for ${theirs.first} until ${w.when(until, work.today)}.`
        : `Kept for the box to ${theirs.first}.`,
      action: { name: "Undo", run: () => void tap(shop, { ...pack, packed: false }) },
    });
    toTheShelf();
  };
  return (
    <JustSold
      theirs={{ ...theirs, items: line.items, roastedOn: line.roastedOn }}
      says={line.bags === 1 ? "It is set aside" : "They are set aside"}
      busy={busy}
      wrong={wrong}
      onPress={() => void put()}
      whole={until !== null}
    >
      <T tone="soft">
        {until
          ? `Keep it for ${theirs.first}. The rest of the order is roasted ${w.onWhen(until, work.today)}, and then all of it goes together.`
          : `It goes in a box to ${line.town ?? theirs.first}.`}
      </T>
    </JustSold>
  );
}

/** With nothing else in the order: it goes to its letter, and they hear that it is ready. */
export function SetAside({
  theirs: t,
  by,
}: {
  readonly theirs: Theirs;
  /** It was promised for then. */
  readonly by: string;
}) {
  const { work } = useShop();
  const { all } = useShelf();
  const { busy, wrong, run } = useTap();
  const toTheShelf = useToTheShelf();
  const mine = all.find((l) => l.number === t.number);
  const others = all.filter((l) => l.number !== t.number && mine && isSamePerson(l, mine));
  const more = others.reduce((n, l) => n + l.bags, 0);
  const letter = letterOf(t.called);
  const put = async () => {
    if (!(await run({ what: "ready", numbers: [t.number] }))) return;
    say(`${t.first} hears that it is ready.`);
    toTheShelf();
  };
  return (
    <JustSold
      theirs={t}
      says={`It is under ${letter} now`}
      busy={busy}
      wrong={wrong}
      onPress={() => void put()}
    >
      {more > 0 ? (
        <T tone="soft">{`${t.first} has ${w.count(more, "more bag")} under ${letter}. Put it with ${more === 1 ? "it" : "them"}.`}</T>
      ) : null}
      <T tone="soft">{`Promised for ${w.deadline(by, work.timeZone, work.today)}.`}</T>
    </JustSold>
  );
}

/** They stand at the counter, and nobody can find the bag (3.22). */
export function NotFound({
  theirs: t,
  order: o,
  line,
  here,
}: {
  readonly theirs: Theirs;
  readonly order: ShopOrder | undefined;
  readonly line: LineHere | undefined;
  readonly here: Waiting | null;
}) {
  const { shop, work } = useShop();
  const go = useGo();
  const zone = work.timeZone;
  const { busy, wrong, run } = usePress();
  useSeen(here);
  const isOne = bagsOf(t.items) === 1;
  const isLoose = useLoose()(t.number);
  const { data: plan } = useAsk(
    getRoast,
    { params: { shop, on: t.roastedOn ?? "next" } },
    { when: t.roastedOn !== null, fresh: 60 },
  );
  // Without a name nobody has ticked it: it only stood on the shelf later.
  const packed = plan?.bagsToPack.find((b) => b.number === t.number && b.packed?.by)?.packed;
  const readyAt = o?.readyAt ?? line?.readyAt ?? null;
  const found = () =>
    run(async () => {
      if (here) {
        await ask(answerHere, { params: { shop, id: here.id }, body: { answer: "here_it_is" } });
        await askPulse(shop);
      }
      go(paths.orderFound(t.number));
    });
  return (
    <Pane
      field={fieldOf(t.items[0]?.look.color)}
      home={paths.orders}
      gap={16}
      tall
      footer={
        <>
          <Button kind="dark" large busy={busy} onPress={found}>
            {isOne ? "Here it is" : "Here they are"}
          </Button>
          <Button kind="pale" large to={paths.wrongBag(t.number, "none")}>
            {isOne ? "It is not here" : "They are not here"}
          </Button>
        </>
      }
    >
      <BigName most={0.64}>
        {`${t.first} is here, and nobody can find the ${isOne ? "bag" : "bags"}.`}
      </BigName>
      <T k="body" tone="soft">
        {here ? `${t.first} told us at ${w.time(here.since, zone)}, at the counter.` : `Look once more.`}
      </T>
      <Wrong>{wrong}</Wrong>
      <On field={null}>
        <View style={{ maxWidth: 620 }}>
          <Rows inset={62}>
            <Row
              strong
              title={`${isOne ? "It" : "They"} should be ${isLoose ? WITH_THE_READY : `under ${letterOf(t.called)}`}`}
              sub={
                isLoose
                  ? "Just sold, and nobody has set it aside yet"
                  : readyAt
                    ? `On the shelf since ${w.deadline(readyAt, zone, work.today)}`
                    : "Nobody has said that it is on the shelf"
              }
              picture={<Tile icon="pin" />}
            />
            <Row
              strong
              title={packed ? `Packed ${w.dayAndTime(packed.at, zone, work.today)}` : "What to look for"}
              sub={w.bagsLine(w.thatGo(t.items))}
              picture={<Tile icon="box" />}
            />
            {o?.neighbor ? (
              <Row
                strong
                title={`${o.neighbor.name} picked up at ${w.time(o.neighbor.at, zone)}`}
                sub="The name next to it on the shelf"
                picture={<Tile icon="people" />}
              />
            ) : null}
          </Rows>
        </View>
      </On>
    </Pane>
  );
}

/** The same by its address: somebody said on the order that they cannot find it. */
export function LookForPage({ number = "" }: { readonly number?: string }) {
  const { shop } = useShop();
  const order = useAsk(getShopOrder, { params: { shop, number } }, { fresh: 10 });
  const { all } = useShelf();
  const here = useHereOf([number]);
  const line = all.find((l) => l.number === number);
  const t = theirsOf(order.data, line);
  if (!t)
    return (
      <Pane title={number} home={paths.orders}>
        <Loaded of={order}>{() => null}</Loaded>
      </Pane>
    );
  return <NotFound theirs={t} order={order.data} line={line} here={here} />;
}

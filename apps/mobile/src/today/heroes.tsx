import type { Home, Order, ShelfBag } from "@eightblocks/contracts";
import { bagOf, meanwhileOf, placeOf } from "@eightblocks/core/live";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture, Hero, Thumb } from "@eightblocks/phone/kit/coffee";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Press } from "@eightblocks/phone/kit/press";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { Section } from "@eightblocks/phone/kit/section";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import { askForNotices, remind } from "@eightblocks/phone/platform/notices";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { guideFor, guideInWords } from "../brew/guides";
import { useBrewSettings } from "../brew/settings";
import { inUnits } from "../brew/units";
import { BREW_PHOTO } from "../look/photos";
import { registerPhone } from "../me/this-phone";
import { starOf } from "../orders/star";
import { useImHere } from "../orders/use-counter";
import { useOrder } from "../orders/use-order";
import { bagsThere, coffeesOf, lookOf, zoneOf } from "../orders/words";
import { paths } from "../paths";
import { useRoaster } from "../roaster/use-roaster";
import { openText, walkText } from "../roaster/words";
import { calmLine, daysLeft, type Next, nextRoastLine, runsOutTitle, type Shelf } from "../shelf/words";

const WHITE = "#FFFFFF";
const HEIGHT = 420;

/** "Your Pink Bourbon runs out Sunday." (App 2.1) */
export function LowHero({
  next: n,
  bag,
  today,
}: {
  readonly next: Next;
  readonly bag: ShelfBag;
  readonly today: string;
}) {
  const over = daysLeft(n, today);
  const title = runsOutTitle(n, today);
  const line = nextRoastLine(n, today);
  return (
    <Hero
      look={n.same ? bag.look : n.coffee.look}
      over={over}
      title={title}
      aside={<T tone="soft">{line}</T>}
      to={paths.shelfBag(bag.id)}
    >
      <Button kind="white" flex to={paths.buyAgain(n.coffee.shop.slug, n.coffee.slug, bag.id)}>
        {`${n.same ? "Order again" : `Order ${w.shortCoffee(n.coffee.name)}`}, ${w.price(n.coffee.priceCents)}`}
      </Button>
    </Hero>
  );
}

/** An order: ready at the counter (App 2.3), or somewhere on its way (2.2). */
export function OrderHero({ number }: { readonly number: string }) {
  const { data: o } = useOrder(number);
  if (!o) return <Card>{<View style={{ height: HEIGHT - 36 }} />}</Card>;
  return placeOf(o.state).is === "ready" && !o.choice ? <ReadyHero order={o} /> : <WaitingHero order={o} />;
}

function ReadyHero({ order: o }: { readonly order: Order }) {
  const { data: shop } = useRoaster(o.shop.slug);
  const imHere = useImHere();
  const { over } = starOf(o);
  const there = bagsThere(o);
  const look = lookOf(o);
  const many = there.length > 1 || (there[0]?.quantity ?? 1) > 1;
  const title = `Your ${coffeesOf(there)} ${many ? "are" : "is"} ready.`;
  const miles = shop?.miles ?? null;
  const open = shop ? openText(shop) : null;
  const name = w.shortShop(o.shop.name);
  return (
    <Hero
      look={look}
      over={over}
      title={title}
      aside={
        <Box gap={2}>
          {miles === null ? null : <T k="card">{walkText(miles)}</T>}
          <T k="small" tone="soft">
            {open ? `${name}, ${open.charAt(0).toLowerCase()}${open.slice(1)}` : o.shop.address}
          </T>
        </Box>
      }
      to={paths.order(o.number)}
      height={450}
    >
      <Button kind="dark" flex to={paths.directions(o.shop.slug)}>
        Directions
      </Button>
      {o.friend ? null : (
        <Button kind="white" flex onPress={() => void imHere(o)}>
          I am here
        </Button>
      )}
    </Hero>
  );
}

/** The day as large as on the page of the order, and where it stands. */
function WaitingHero({ order: o }: { readonly order: Order }) {
  const { text, large } = useLook();
  const look = lookOf(o);
  const field = fieldOf(look.color);
  const s = starOf(o);
  const when = whenOf(o);
  return (
    <On field={field}>
      <Press
        feel="card"
        to={paths.order(o.number)}
        round={byOs(34, 28)}
        style={{
          minHeight: HEIGHT * Math.min(text, 1.35),
          backgroundColor: field.field,
          overflow: "hidden",
        }}
      >
        <View style={{ position: "absolute", right: -26, bottom: -40 }}>
          {/* In large letters the words beside it get some of its place. */}
          <BagPicture look={look} height={large ? 260 : 330} alt={coffeesOf(o.items)} />
        </View>
        <Box flex p={20} spread="between" gap={20}>
          <Box gap={12}>
            <T tone="soft" w={600}>
              {s.over}
            </T>
            {s.day === undefined ? <T k="hero">{s.title}</T> : <T k="dateHuge">{s.day}</T>}
            <Box pt={4}>
              {s.aside?.title ? <T k="card">{s.aside.title}</T> : null}
              {/* The bag stands beside it. */}
              <T k="small" tone="soft" style={{ maxWidth: 168 * Math.min(text, 1.35) }}>
                {o.shop.name}
              </T>
            </Box>
          </Box>
          {when ? (
            <Box gap={2} style={{ width: 150 * Math.min(text, 1.35) }}>
              <T k="small" tone="soft">
                {when.name}
              </T>
              {when.lines.map((line) => (
                <T key={line} k="row" w={600}>
                  {line}
                </T>
              ))}
            </Box>
          ) : null}
        </Box>
      </Press>
    </On>
  );
}

/** "Pick up from Wed, Apr 21, 10:00 am", "Arrives Apr 19 to 20". When they have to choose first, nothing that was planned is true: "Answer by". */
function whenOf(o: Order): { readonly name: string; readonly lines: readonly string[] } | null {
  if (o.choice && o.choice.kind !== "moved" && o.choice.kind !== "not_ready") {
    const { answerBy } = o.choice;
    return {
      name: "Answer by",
      lines: [w.day(w.dayAt(answerBy, zoneOf(o)), o.today), w.time(answerBy, zoneOf(o))],
    };
  }
  const now = meanwhileOf(o.state);
  if (now.is === "stays_in_shop")
    return now.isTold ? { name: "You choose", lines: ["A new bag, or your money back"] } : null;
  if (now.is === "do_not_drink" || now.is === "not_ready") return null;
  const bag = bagOf(now);
  if (o.get === "pickup") {
    if (!o.pickupFrom || now.is === "ready") return null;
    const day = w.dayAt(o.pickupFrom, zoneOf(o));
    return { name: "Pick up from", lines: [w.day(day, o.today), w.time(o.pickupFrom, zoneOf(o))] };
  }
  return o.arrives && bag !== "with_the_mail"
    ? { name: "Arrives", lines: [w.days(o.arrives.from, o.arrives.until)] }
    : null;
}

/** "Your Guji Hambela is at its best from today." (App 2.4), and one press starts the clock. */
export function BestHero({ bag: b, shelf }: { readonly bag: ShelfBag; readonly shelf: Shelf }) {
  const { text } = useLook();
  const { settings } = useBrewSettings();
  const guide = guideFor(b, shelf.usualBrew);
  const title = `Your ${w.shortCoffee(b.name)} is at its best from today.`;
  return (
    <Box
      round={byOs(34, 28)}
      style={{ minHeight: HEIGHT * Math.min(text, 1.3), overflow: "hidden", backgroundColor: "#2A2C2F" }}
    >
      <Photo source={BREW_PHOTO[guide.method]} style={{ position: "absolute", inset: 0 }} alt="" />
      <View
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: "linear-gradient(180deg, rgba(14,15,17,0.5) 0%, rgba(14,15,17,0.68) 100%)",
        }}
      />
      <Box flex p={20} spread="between" gap={24}>
        <Press to={paths.shelfBag(b.id)}>
          <Box gap={10}>
            <T w={600} color={WHITE}>{`Day ${b.daysOld}`}</T>
            <T k="hero" color={WHITE}>
              {title}
            </T>
          </Box>
        </Press>
        <Box gap={14}>
          <T color={WHITE}>{inUnits(guideInWords(guide), settings)}</T>
          <Box row gap={10} wrap>
            <Button kind="white" icon="play" narrow to={paths.brewing(guide.key, { bag: b.id })}>
              Start
            </Button>
            <Button kind="onPicture" narrow to={paths.brewBag(b.id)}>
              Another way
            </Button>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

/** "Nothing on the way." (App 2.6): until when it lasts, and the last moment to order without a gap. */
export function QuietCard({
  next: n,
  bags,
  today,
}: {
  readonly next: Next | null;
  readonly bags: readonly ShelfBag[];
  readonly today: string;
}) {
  const calm = n ? calmLine(n, today) : null;
  const cups = bags.reduce((all, b) => all + b.cups, 0);
  const says =
    calm?.text ??
    (cups > 0
      ? `You have about ${w.count(cups, "cup")} of coffee at home.`
      : "Your shelf is empty. See what roasts next.");
  return (
    <Card p={20} gap={16}>
      <Box gap={8}>
        <T k="coffee">Nothing on the way.</T>
        <T k="body" tone="soft">
          {says}
        </T>
      </Box>
      <Box row gap={10} wrap>
        {n && calm?.canOrder ? (
          <>
            <Button narrow to={paths.buyAgain(n.coffee.shop.slug, n.coffee.slug, n.bag)}>
              {n.roast
                ? `Order for ${w.nearDay(n.roast.on, today)}`
                : `Order, ${w.price(n.coffee.priceCents)}`}
            </Button>
            <RemindMe next={n} today={today} />
          </>
        ) : (
          <Button kind="soft" narrow to={paths.shop}>
            See the coffees
          </Button>
        )}
      </Box>
    </Card>
  );
}

const MORNING = 9;
/** On the last day to order, in the morning. The phone keeps it by itself. */
function RemindMe({ next: n, today }: { readonly next: Next; readonly today: string }) {
  const [isSet, setIsSet] = useState(false);
  const day = n.roast ? w.dayAt(n.roast.orderBy, n.timeZone) : today;
  if (!n.roast || day === today) return null;
  const when = w.when(day, today);
  const set = async () => {
    if ((await askForNotices().catch(() => "no")) !== "yes") {
      feel.no();
      return say("Your phone does not let us. You can change that in its settings");
    }
    // The phone does this one by itself, also without a signal. Our server hears that it may.
    void registerPhone("quietly").catch(() => undefined);
    const [y = 0, m = 1, d = 1] = day.split("-").map(Number);
    const name = w.shortCoffee(n.coffee.name);
    await remind({
      id: `order-by:${n.coffee.id}`,
      title: `Order your ${name} today`,
      body: `${w.shortShop(n.coffee.shop.name)} roasts it ${w.when(n.roast?.on ?? day, day)}. Order by ${w.time(n.roast?.orderBy ?? "", n.timeZone)}.`,
      at: new Date(y, m - 1, d, MORNING),
      opens: `/shelf/again/${n.coffee.shop.slug}/${n.coffee.slug}`,
      kind: "runs_out",
    });
    feel.done();
    setIsSet(true);
    say(`We remind you ${when} at 9:00 am`);
  };
  return (
    <Button kind="soft" narrow onPress={() => void set()} off={isSet}>
      {isSet ? `We remind you ${when}` : `Remind me ${when}`}
    </Button>
  );
}

/** The next roast that somebody new can still have a bag of (App 2.5). */
export function FirstHero({ data }: { readonly data: Home }) {
  const { today } = data.market;
  const [c] = [...data.week.filter((x) => x.roast)].sort((a, b) =>
    (a.roast?.orderBy ?? "").localeCompare(b.roast?.orderBy ?? ""),
  );
  const coffee = c ?? data.ready[0];
  if (!coffee) return null;
  const zone = data.roasts.find((r) => r.shop.id === coffee.shop.id)?.timeZone ?? data.roasts[0]?.timeZone;
  const over = coffee.roast && c ? `Roasts ${w.when(coffee.roast.on, today)}` : "Ready now";
  const shop = [w.shortShop(coffee.shop.name), coffee.miles === null ? null : w.miles(coffee.miles)]
    .filter(Boolean)
    .join(", ");
  const by =
    coffee.roast && c && zone
      ? `Order by ${w.deadline(coffee.roast.orderBy, zone, today).replace(" today", "")}.`
      : "";
  return (
    <Hero
      look={coffee.look}
      over={over}
      title={coffee.name}
      sub={w.sentence(coffee.notes.join(", "))}
      aside={<T tone="soft">{`${shop}. ${by}`}</T>}
      to={paths.coffee(coffee.shop.slug, coffee.slug)}
      bag={280}
    >
      <Button kind="white" flex to={paths.coffee(coffee.shop.slug, coffee.slug)}>
        {`See it, ${w.price(coffee.priceCents)}`}
      </Button>
    </Hero>
  );
}

/** What else is ready at the shop where their order waits (App 2.3). */
export function WhileThere({ number, today }: { readonly number: string; readonly today: string }) {
  const { data: o } = useOrder(number);
  if (!o || placeOf(o.state).is !== "ready") return null;
  return <ReadyThere shop={o.shop.slug} mine={o.items.map((i) => i.name)} today={today} />;
}
function ReadyThere({
  shop,
  mine,
  today,
}: {
  readonly shop: string;
  readonly mine: readonly string[];
  readonly today: string;
}) {
  const { data } = useRoaster(shop);
  const others = (data?.ready ?? []).filter((c) => !mine.includes(c.name)).slice(0, 3);
  if (others.length === 0) return null;
  return (
    <Section title="While you are there">
      <Rows inset={80}>
        {others.map((c) => (
          <Row
            key={c.id}
            strong
            picture={<Thumb look={c.look} />}
            title={c.name}
            sub={c.ready ? `Ready, roasted ${w.day(c.ready, today)}` : undefined}
            end={w.price(c.priceCents)}
            to={paths.buyAgain(c.shop.slug, c.slug) as Href}
          />
        ))}
      </Rows>
    </Section>
  );
}

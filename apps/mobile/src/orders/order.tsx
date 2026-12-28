import { type Order, reportProblem } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useRef } from "react";
import { Linking, type ScrollViewInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ask } from "../api/ask";
import { usePress } from "../api/use-press";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { BagPicture, Thumb } from "../kit/coffee";
import { Wrong } from "../kit/field";
import { useGo } from "../kit/go";
import { Loaded } from "../kit/loaded";
import { BestBar } from "../kit/marks";
import { openMenu } from "../kit/menu";
import { Page, TOP_ROUND } from "../kit/page";
import { Round } from "../kit/round";
import { Card, Row, Rows } from "../kit/rows";
import { On, T } from "../kit/text";
import { Timeline } from "../kit/timeline";
import { fieldOf } from "../look/colors";
import { useLook } from "../look/look";
import { byOs, isIphone } from "../look/os";
import { paths } from "../paths";
import { useRoasterNear } from "../roaster/use-roaster";
import { openText, walkText } from "../roaster/words";
import { shortCoffee } from "../shop/words";
import { ChoicePart } from "./choice";
import { MoneyBack } from "./money-back";
import { useOrderMenu } from "./order-menu";
import { renewOrders, useOrder } from "./use-order";
import { coffeesOf, friendOf, isUnsafe, type Star, starOf, stepsOf, zoneOf } from "./words";

/** One order in all its states (App 5.4 to 5.17, 5.31 to 5.34, 5.45). The day is the hero of the page. */
export function OrderScreen() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const page = useOrder(number);
  const menu = useOrderMenu();
  const { width } = useLook();
  const scroll = useRef<ScrollViewInstance>(null);
  const o = page.data;
  // It stands somewhere else after an answer, and the top says where.
  const stands = o ? `${o.status}/${o.choice?.kind}/${o.planned}/${o.shipTo?.street}` : "";
  const before = useRef("");
  useEffect(() => {
    if (before.current && stands && before.current !== stands) scroll.current?.scrollTo({ y: 0 });
    before.current = stands;
  }, [stands]);
  if (!o)
    return (
      <Page home={paths.orders}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  if (o.status === "cancelled" || o.status === "refunded")
    return <MoneyBack order={o} onRefresh={page.refetch} />;
  const star = o.choice ? choiceStar(o) : starOf(o);
  const look = o.items[0]?.look ?? { color: "straw" as const, bag: null };
  const field = fieldOf(look.color);
  return (
    <Page
      home={paths.orders}
      top={<Top star={star} order={o} />}
      topHeight={HEIGHT}
      topIsDark={field.ink === "#FFFFFF"}
      topRound
      gap={20}
      scroll={scroll}
      onRefresh={page.refetch}
      right={
        <Round
          icon={isIphone ? "more" : "moreUpright"}
          label="More"
          onPress={() => openMenu({ items: menu(o), at: { x: width - 16, y: byOs(108, 120) } })}
        />
      }
    >
      <Notes order={o} />
      {star.text ? <T tone="soft">{star.text}</T> : null}
      {o.choice ? <ChoicePart order={o} /> : isUnsafe(o) ? null : <Buttons order={o} />}
      <Below order={o} />
    </Page>
  );
}

const HEIGHT = 430;

/** The color of the coffee, the day or a sentence, and the bag that looks in from the right. */
function Top({ star: s, order: o }: { readonly star: Star; readonly order: Order }) {
  const insets = useSafeAreaInsets();
  const { text } = useLook();
  const look = o.items[0]?.look ?? { color: "straw" as const, bag: null };
  const field = fieldOf(look.color);
  const isDay = s.day !== undefined;
  const k = Math.min(text, 1.25);
  const height = (isDay ? HEIGHT : 446) * k + insets.top - 54 + TOP_ROUND;
  const isReady = o.status === "ready";
  return (
    <On field={field}>
      <View style={{ height, backgroundColor: field.field, overflow: "hidden" }}>
        {/* Pulled down, the color goes on above. */}
        <View
          style={{
            position: "absolute",
            top: -800,
            height: 800,
            left: 0,
            right: 0,
            backgroundColor: field.field,
          }}
        />
        <View
          style={{ position: "absolute", right: isDay ? -14 : -24, bottom: TOP_ROUND + (isDay ? -50 : -74) }}
        >
          <BagPicture look={look} height={isDay ? 330 : 290} />
        </View>
        <Box gap={12} px={22} style={{ paddingTop: insets.top + byOs(58, 66) }}>
          <T w={600} tone="soft">
            {s.over}
          </T>
          {s.day !== undefined ? <T k="dateHuge">{s.day}</T> : null}
          {s.title ? (
            <T k="hero" style={{ maxWidth: 330 }}>
              {s.title}
            </T>
          ) : null}
        </Box>
        <Box style={{ position: "absolute", left: 22, bottom: TOP_ROUND + 26, width: 176 }} gap={2}>
          {isReady ? <WayThere order={o} star={s} /> : <Aside {...(s.aside ?? { title: "", text: "" })} />}
        </Box>
      </View>
    </On>
  );
}

const Aside = ({ title, text }: { readonly title: string; readonly text: string }) => (
  <>
    {title ? <T k="card">{title}</T> : null}
    {text ? (
      <T k="small" tone="soft">
        {text}
      </T>
    ) : null}
  </>
);

/** "16 min walk", from the neighborhood that somebody chose. */
function WayThere({ order: o, star }: { readonly order: Order; readonly star: Star }) {
  const miles = useRoasterNear(o.shop.slug)?.miles ?? null;
  return (
    <Aside
      title={miles === null ? w.shortShop(o.shop.name) : walkText(miles)}
      text={star.aside?.text || (o.shop.street ?? o.shop.address)}
    />
  );
}

/** Something changed after paying: the top says what, and the page below asks (App 5.22, 5.31, 5.32). */
function choiceStar(o: Order): Star {
  const c = o.choice;
  if (!c) return starOf(o);
  const shop = w.shortShop(o.shop.name);
  const { today } = o;
  switch (c.kind) {
    case "moved": {
      const day = c.roastOn ?? o.roastOn ?? today;
      const later = c.wasOn ? Math.round((Date.parse(day) - Date.parse(c.wasOn)) / 86_400_000) : 0;
      const ready =
        o.get === "pickup"
          ? c.pickupFrom
            ? ` and is ready ${w.dayAndTime(c.pickupFrom, zoneOf(o), today)}`
            : ""
          : o.arrives
            ? ` and arrives ${w.days(o.arrives.from, o.arrives.until)}`
            : "";
      return {
        over: `New date from ${shop}`,
        day: w.dayNumber(day),
        aside: {
          title: `Now ${w.weekdayName(day)}`,
          text:
            later > 0
              ? `${w.sentence(w.numberWord(later))} ${later === 1 ? "day" : "days"} later than planned`
              : "",
        },
        text: [
          c.shopSays,
          `Your ${coffeesOf(o.items)} now roasts ${w.day(day, today)}${ready}.`,
          c.withoutAnswer === "refund"
            ? "It moved for the second time, so please tell us."
            : "You do not have to do anything.",
        ]
          .filter(Boolean)
          .join(" "),
      };
    }
    case "cannot_make":
      return {
        over: `From ${o.shop.name}`,
        title: o.roastOn ? `It missed ${w.weekdayName(o.roastOn)}’s roast.` : "It is not there any more.",
        text: `${c.shopSays ?? "The last places in this roast were taken in the same minute."} Pick what works for you. If you do nothing by ${w.dayAndTime(c.answerBy, zoneOf(o), today)}, we refund you in full.`,
      };
    case "returned": {
      const says = c.note ? `USPS says: ${c.note.replace(/[.]$/, "")}. ` : "";
      return {
        ...starOf(o),
        text: `${says}Your coffee is fine. ${
          c.fault === "carrier"
            ? "The address was right, so this was USPS and not you."
            : "If the address was right, it was USPS. Then we send it again for free, or you get your money back."
        }`,
      };
    }
    case "late":
      return {
        over: `${w.sentence(w.daysLong(o.promises.lateDays))} late`,
        title: "Your box is late.",
        text: `${
          o.box?.newsAt
            ? `USPS last saw it on ${w.day(w.dayAt(o.box.newsAt, zoneOf(o)), today)}${o.box.news ? `: ${o.box.news.replace(/[.]$/, "")}` : ""}. `
            : "USPS has not told us where it is. "
        }We are looking for it, and you do not have to wait for that.`,
      };
    case "shop_closed":
      return {
        over: "Closed, or not ready?",
        title: "Sorry, this is not on you.",
        text: `We told ${shop} right away${c.holdUntil ? `, and your bag waits longer, until ${w.day(c.holdUntil, today)}` : ""}.`,
      };
    default:
      return starOf(o);
  }
}

/** The one or two things that matter now. */
function Buttons({ order: o }: { readonly order: Order }) {
  const go = useGo();
  const mayShip = o.allowed.includes("ship_instead") && o.shipInstead !== null;
  const postage = o.shipInstead ? w.usd(o.shipInstead.cents) : "";
  const directions = (kind: "main" | "soft") => (
    <Button flex kind={kind} onPress={() => go(paths.directions(o.shop.slug))}>
      Directions
    </Button>
  );
  if (o.late !== "on_time") {
    return o.chooseFrom ? (
      <T k="small" tone="soft">
        {`Not ready by ${w.deadline(o.chooseFrom, zoneOf(o), o.today)}? Then you choose: wait, or all your money back.`}
      </T>
    ) : null;
  }
  switch (o.status) {
    case "placed":
      return o.gift?.waits ? (
        <Button to={paths.askFriend(o.number)}>{`Write to ${friendOf(o.gift)} again`}</Button>
      ) : null;
    case "ready":
      if (o.holdUntil !== null && o.holdUntil <= o.today)
        return (
          <Box row gap={10}>
            {mayShip ? (
              <Button flex kind="soft" to={paths.ship(o.number)}>{`Ship, ${postage}`}</Button>
            ) : null}
            <Button flex to={paths.counter(o.number)}>
              I am here
            </Button>
          </Box>
        );
      return (
        <Box row gap={10}>
          {directions("soft")}
          <Button flex to={paths.counter(o.number)}>
            I am here
          </Button>
        </Box>
      );
    case "expired":
      return o.keptUntil && o.keptUntil >= o.today ? (
        <Box gap={10}>
          {mayShip ? <Button to={paths.ship(o.number)}>{`Ship it, ${postage}`}</Button> : null}
          <Button kind={mayShip ? "soft" : "main"} to={paths.counter(o.number)}>
            I am here
          </Button>
        </Box>
      ) : null;
    case "fulfilled":
      return o.gotItAt && !o.gift ? (
        <Button to={paths.shelf}>
          {o.items.reduce((n, i) => n + i.quantity, 0) > 1 ? "See them on my shelf" : "See it on my shelf"}
        </Button>
      ) : null;
    default:
      return null;
  }
}

/** Lines below, by what the state of the order lets somebody do. */
function Below({ order: o }: { readonly order: Order }) {
  const steps = stepsOf(o);
  const best = isUnsafe(o) ? undefined : o.items.find((i) => i.best);
  const isWaiting = ["placed", "scheduled"].includes(o.status);
  const isPickup = o.get === "pickup" && !o.gotItAt && o.status !== "expired";
  const mayShip = o.allowed.includes("ship_instead") && o.shipInstead !== null;
  const timeline = <Timeline steps={steps} />;
  const bestDays = best?.best && best.roastedOn ? <Best item={best} today={o.today} /> : null;
  const paid = w.usd(o.money.totalCents);
  const facts = (
    <Rows>
      {isPickup || o.status === "expired" ? (
        <Row
          icon="shop"
          title={o.shop.name}
          sub={[o.shop.address, openLine(o)].filter(Boolean).join(", ")}
          to={paths.directions(o.shop.slug)}
        />
      ) : null}
      {isPickup || o.status === "expired" ? (
        <Row icon="person" sign="gray" title="A friend picks it up" to={paths.friend(o.number)} />
      ) : null}
      {mayShip && (o.status === "ready" || o.status === "roasted") ? (
        <Row
          icon="truck"
          sign="brown"
          title="Ship it instead"
          sub={o.shipInstead ? w.usd(o.shipInstead.cents) : undefined}
          to={paths.ship(o.number)}
        />
      ) : null}
      {o.status === "ready" ? <ShopIsClosed order={o} /> : null}
      {o.box?.tracking && o.status === "shipped" ? (
        <Row
          icon="truck"
          sign="brown"
          title="Track with USPS"
          leaves
          onPress={() => void Linking.openURL(w.tracking(o.box?.tracking ?? ""))}
        />
      ) : null}
      {o.get === "shipping" && o.shipTo && !o.gotItAt ? (
        <Row
          icon="pin"
          sign="gray"
          title={
            o.shipTo.street
              ? [o.shipTo.street, o.shipTo.unit].filter(Boolean).join(", ")
              : `${o.shipTo.city}, ${o.shipTo.region}`
          }
          sub={o.shipTo.recipient}
        />
      ) : null}
      {o.status === "shipped" && o.box?.status === "late" ? (
        <Row icon="help" sign="gray" title="I need it sooner" to={paths.talk(o.number)} />
      ) : null}
      {o.status === "fulfilled" && o.gotItAt ? (
        o.get === "shipping" ? (
          <Row
            icon="help"
            sign="red"
            title={o.gift ? `${friendOf(o.gift)} does not have it` : "It is not here"}
            to={paths.problemOf(o.number, "missing")}
          />
        ) : (
          <Row
            icon="help"
            sign="red"
            title="That was not me"
            to={paths.problemOf(o.number, "counter", { first: "given_to_someone_else" })}
          />
        )
      ) : null}
      {o.replaces ? null : (
        <Row icon="receipt" sign="gray" title="Receipt" end={paid} to={paths.receipt(o.number)} />
      )}
    </Rows>
  );
  return (
    <>
      {["ready", "shipped", "fulfilled"].includes(o.status) ? (
        <>
          {facts}
          {timeline}
          {bestDays}
        </>
      ) : (
        <>
          {timeline}
          {bestDays}
          {facts}
        </>
      )}
      {o.items.length > 1 || o.gift || o.regular ? <WhatsIn order={o} /> : null}
      {o.askAbout ? (
        <Rows>
          <Row
            icon="heart"
            sign="berry"
            title="Would you buy it again?"
            sub="One tap. The roaster sees totals only, never who"
            to={paths.again(o.number, o.askAbout)}
          />
        </Rows>
      ) : null}
      {isWaiting ? (
        <Rows>
          {o.allowed.includes("change") ? (
            <Row
              title={o.gift?.waits ? "I know the address" : "Change this order"}
              sub={o.changeUntil ? `Until ${w.dayAndTime(o.changeUntil, zoneOf(o), o.today)}` : undefined}
              to={paths.change(o.number)}
            />
          ) : null}
          {o.allowed.includes("cancel") ? (
            <Row title="Cancel order" tone="danger" to={paths.cancel(o.number)} />
          ) : null}
        </Rows>
      ) : null}
      {o.isTest ? null : (
        <Rows>
          {o.status === "expired" ? (
            <Row icon="help" sign="gray" title="Something went wrong" to={paths.talk(o.number)} />
          ) : isWaiting ? (
            <Row
              icon="talk"
              sign="green"
              title={o.talkId ? "Our conversation" : "Ask us"}
              to={paths.talk(o.number)}
            />
          ) : (
            <Row icon="help" sign="gray" title="Something is wrong" to={paths.problem(o.number)} />
          )}
          {o.talkId && !isWaiting ? (
            <Row icon="talk" sign="green" title="Our conversation" to={paths.talk(o.number)} />
          ) : null}
        </Rows>
      )}
    </>
  );
}

const openLine = (o: Order): string =>
  lower(openText({ hours: o.shop.hours, closedDays: [], timeZone: o.shop.timeZone }, new Date(o.now)) ?? "");
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** "Best from April 27 to May 18", with where it stands today. */
function Best({ item: i, today }: { readonly item: Order["items"][number]; readonly today: string }) {
  if (!i.best || !i.roastedOn) return null;
  const days = (from: string, until: string) =>
    Math.round((Date.parse(until) - Date.parse(from)) / 86_400_000);
  const [rest, best] = [days(i.roastedOn, i.best.from), days(i.best.from, i.best.until)];
  return (
    <Card gap={12}>
      <T k="row" w={600}>{`Best from ${w.monthDay(i.best.from)} to ${w.monthDay(i.best.until)}`}</T>
      <BestBar rest={rest} best={best} fade={Math.round(best * 0.7)} at={days(i.roastedOn, today)} words />
    </Card>
  );
}

function WhatsIn({ order: o }: { readonly order: Order }) {
  return (
    <Rows
      title={o.gift ? `For ${o.gift.to}` : "In this order"}
      inset={80}
      note={o.gift?.note ? `“${o.gift.note}”` : undefined}
    >
      {o.items.map((i) => (
        <Row
          key={i.id}
          strong
          picture={<Thumb look={i.look} />}
          title={i.quantity > 1 ? `${i.quantity} ${shortCoffee(i.name)}` : shortCoffee(i.name)}
          sub={o.gift?.waits ? i.size : `${i.size}, ${w.grind(i.grind)}`}
          end={w.usd(i.cents)}
        />
      ))}
      {o.regular ? (
        <Row
          icon="repeat"
          sign="brown"
          title={w.sentence(w.everyWeeks(o.regular.everyWeeks))}
          sub="Regular order"
          to={paths.regular(o.regular.id)}
        />
      ) : null}
    </Rows>
  );
}

/** Somebody stands before a closed door. One press tells the shop, and the page asks what to do now (App 5.33). */
function ShopIsClosed({ order: o }: { readonly order: Order }) {
  const { busy, wrong, run } = usePress();
  return (
    <Box>
      <Row
        icon="help"
        sign="gray"
        title="The shop is closed"
        busy={busy}
        onPress={() =>
          void run(async (key) => {
            await ask(
              reportProblem,
              { params: { number: o.number }, body: { kind: "shop_closed" } },
              { key },
            );
            await renewOrders();
          })
        }
      />
      {wrong ? (
        <Box px={16} pb={12}>
          <Wrong>{wrong}</Wrong>
        </Box>
      ) : null}
    </Box>
  );
}

/** What somebody has to know before anything else on this page. */
function Notes({ order: o }: { readonly order: Order }): ReactNode {
  const open = o.problems.filter((p) => !["approved", "closed", "declined"].includes(p.status));
  const stops = o.stops.filter((s) => s.choice === null || s.kind === "safety");
  const newBag = o.newBags.at(-1);
  const lost = o.gift?.waits && o.gift.asked?.bounced ? o.gift : null;
  return (
    <Rows>
      {o.isTest ? (
        <Row
          icon="info"
          sign="yellow"
          title="This is a test order"
          sub="Nothing was paid. It disappears after a day"
        />
      ) : null}
      {stops.map((s) => {
        const isDanger = s.kind === "safety" && !s.fineAgain;
        return (
          <Row
            key={s.id}
            icon={isDanger ? "warning" : "info"}
            sign={isDanger ? "red" : "yellow"}
            title={
              isDanger
                ? `Please do not drink your ${s.coffee}`
                : s.kind === "safety"
                  ? `Your ${s.coffee} is fine after all`
                  : `Your ${s.coffee} did not turn out right`
            }
            sub={`Roasted ${w.day(s.roastedOn, o.today)}. ${isDanger ? "Read what to do" : "A new bag, or your money back"}`}
            to={paths.stopped(o.number, s.id)}
          />
        );
      })}
      {lost ? (
        <Row
          icon="mail"
          sign="yellow"
          title={`Our email to ${friendOf(lost)} came back`}
          sub={`${lost.asked?.email ?? "The address"} does not work`}
          to={paths.askFriend(o.number)}
        />
      ) : null}
      {newBag ? (
        <Row
          icon="bag"
          title="A new bag is on its way"
          sub={`${newBag.number}${newBag.roastOn ? `, roasts ${w.day(newBag.roastOn, o.today)}` : ""}`}
          to={paths.order(newBag.number)}
        />
      ) : null}
      {o.replaces ? (
        <Row
          icon="bag"
          title="This is your new bag"
          sub={`Nothing to pay. It is for ${o.replaces}`}
          to={paths.order(o.replaces)}
        />
      ) : null}
      {open.map((p) => (
        <Row
          key={p.id}
          icon="mail"
          title={p.status === "waits_for_photo" ? "We still need a photo" : "We are looking at your report"}
          sub={w.problem(p.kind)}
          to={paths.report(o.number, p.id)}
        />
      ))}
    </Rows>
  );
}

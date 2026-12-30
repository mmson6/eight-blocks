import { type Here, type Order, reportProblem } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture, Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded, StaleLine } from "@eightblocks/phone/kit/loaded";
import { BestBar } from "@eightblocks/phone/kit/marks";
import { openMenu } from "@eightblocks/phone/kit/menu";
import { Page, TOP_ROUND } from "@eightblocks/phone/kit/page";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { On, T } from "@eightblocks/phone/kit/text";
import { Timeline } from "@eightblocks/phone/kit/timeline";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { PAGE_WIDTH, useLook } from "@eightblocks/phone/look/look";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useRef } from "react";
import { Linking, type ScrollViewInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useComing } from "../me/lock-screen";
import { paths } from "../paths";
import { AppleButton } from "../platform/wallet";
import { useRoasterNear } from "../roaster/use-roaster";
import { openText, walkText } from "../roaster/words";
import { fadeAfter } from "../shop/words";
import { ChoicePart } from "./choice";
import { atTheCounter } from "./counter-words";
import { useIntoWallet } from "./into-wallet";
import { MoneyBack } from "./money-back";
import { useOrderMenu } from "./order-menu";
import { isJustBought, mayRingFor, useAtCounter, useImHere, useSayHere, waitsThere } from "./use-counter";
import { renewOrders, useOrder } from "./use-order";
import {
  choiceStar,
  friendOf,
  isLastDay,
  isUnsafe,
  lookOf,
  otherHours,
  type Star,
  starOf,
  stepsOf,
  whereToStand,
  zoneOf,
} from "./words";

/** One order in all its states (App 5.4 to 5.17, 5.31 to 5.34, 5.45, C.2, C.6, C.7, C.9, C.10, C.12). The day is the hero of the page. */
export function OrderScreen() {
  const { number = "" } = useLocalSearchParams<{ number: string }>();
  const page = useOrder(number);
  const menu = useOrderMenu();
  const { width } = useLook();
  const scroll = useRef<ScrollViewInstance>(null);
  const o = page.data;
  // Also after "The shop is closed": somebody may be on the way to open the door.
  const isWaiting = o !== undefined && mayRingFor(o);
  const here = useAtCounter(number, isWaiting);
  const coming = useComing(o);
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
  if (o.status === "cancelled" || o.status === "refunded") return <MoneyBack order={o} page={page} />;
  const star = o.choice ? choiceStar(o) : starOf(o, coming.isComing);
  const stays = w.staysInTheShop(o);
  const field = fieldOf(lookOf(o).color);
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
      <StaleLine of={page} />
      <Notes order={o} />
      {star.text ? <T tone="soft">{star.text}</T> : null}
      {isWaiting && here ? <TheySay order={o} here={here} /> : null}
      {o.choice ? (
        <ChoicePart order={o} />
      ) : stays ? (
        <ChooseAfterStop order={o} />
      ) : isUnsafe(o) && o.gotItAt ? null : (
        <Buttons order={o} coming={coming} />
      )}
      {o.choice || stays ? null : <AtTheShop order={o} />}
      <Below order={o} />
    </Page>
  );
}

/** Nothing of it leaves the shop, so there is one thing left to do. What was wrong with it stands on the next page. */
function ChooseAfterStop({ order: o }: { readonly order: Order }) {
  const stop = w.openStop(o);
  return stop ? <Button to={paths.stopped(o.number, stop.id)}>Choose</Button> : null;
}

const HEIGHT = 430;

/** The color of the coffee, the day or a sentence, and the bag that looks in from the right. */
function Top({ star: s, order: o }: { readonly star: Star; readonly order: Order }) {
  const insets = useSafeAreaInsets();
  const { text, width, large } = useLook();
  // On a wide screen the words begin where the cards below them do.
  const side = Math.max(22, (width - PAGE_WIDTH) / 2);
  const look = lookOf(o);
  const field = fieldOf(look.color);
  const isDay = s.day !== undefined;
  const k = Math.min(text, 1.25);
  const height = (isDay ? HEIGHT : 446) * k + insets.top - 54 + TOP_ROUND;
  const isReady = o.status === "ready" && !w.staysInTheShop(o);
  return (
    <On field={field}>
      <View style={{ minHeight: height, backgroundColor: field.field, overflow: "hidden" }}>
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
          style={{
            position: "absolute",
            right: (isDay ? -14 : -24) + side - 22,
            bottom: TOP_ROUND + (isDay ? -50 : -74),
          }}
        >
          {/* Large words need some of its room. */}
          <BagPicture look={look} height={(isDay ? 330 : 290) * (large ? 0.8 : 1)} />
        </View>
        <Box gap={12} px={side} style={{ paddingTop: insets.top + byOs(58, 66) }}>
          <T w={600} tone="soft" {...(s.title ? {} : { accessibilityRole: "header" as const })}>
            {s.over}
          </T>
          {s.day !== undefined ? <T k="dateHuge">{s.day}</T> : null}
          {s.title ? (
            <T k="hero" style={{ maxWidth: 330 }}>
              {s.title}
            </T>
          ) : null}
        </Box>
        <Box
          gap={2}
          pt={20}
          style={{ marginTop: "auto", marginLeft: side, marginBottom: TOP_ROUND + 26, width: 176 * k }}
        >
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

/** What the shop has said since "I am here" (App C.4, C.12), or since somebody stood at its closed door (roasters 2.14). */
function TheySay({ order: o, here }: { readonly order: Order; readonly here: Here }) {
  if (["quiet", "say_name", "done"].includes(here.state)) return null;
  const { title, line, sign, mayRing } = atTheCounter(o, here, false);
  const isThere = here.state === "told" || here.state === "seen";
  // It has rung three times within the hour.
  const isEnough = here.state === "not_here" && !mayRing;
  return (
    <Rows>
      <Row
        icon={sign === "seen" ? "check" : sign === "door" ? "shop" : isThere ? "bell" : "info"}
        title={title}
        sub={isEnough ? "At the counter, say your name." : line}
        {...(isThere ? { to: paths.counter(o.number) } : {})}
      />
    </Rows>
  );
}

/** The one or two things that matter now. */
function Buttons({
  order: o,
  coming,
}: {
  readonly order: Order;
  readonly coming: ReturnType<typeof useComing>;
}) {
  const go = useGo();
  const imHere = useImHere();
  const mayShip = o.allowed.includes("ship_instead") && o.shipInstead !== null;
  const postage = o.shipInstead ? w.usd(o.shipInstead.cents) : "";
  const directions = (kind: "main" | "soft") => (
    <Button flex kind={kind} onPress={() => go(paths.directions(o.shop.slug))}>
      Directions
    </Button>
  );
  const hereButton = (kind: "main" | "soft" = "main") => (
    <Button flex kind={kind} onPress={() => void imHere(o)}>
      I am here
    </Button>
  );
  if (
    o.newTime &&
    o.late === "on_time" &&
    o.pickupFrom &&
    !["ready", "fulfilled", "expired"].includes(o.status)
  )
    return (
      <Box gap={12}>
        <Card gap={3}>
          <T k="h3" w={600}>
            Please wait for our notice before you go.
          </T>
          <T tone="soft">You get it the moment your bag is on the shelf.</T>
        </Card>
        <T k="small" tone="soft">
          {`Not ready by ${w.deadline(o.pickupFrom, zoneOf(o), o.today)}? Then you choose: wait, or all your money back.`}
        </T>
      </Box>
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
      if (o.gift?.waits)
        return <Button to={paths.askFriend(o.number)}>{`Write to ${friendOf(o.gift)} again`}</Button>;
      return isJustBought(o) && mayRingFor(o) ? (
        <Button kind="soft" onPress={() => void imHere(o)}>
          I am here
        </Button>
      ) : null;
    case "ready":
      // The friend has the button on a page of their own (App C.8).
      if (o.friend) return <Button to={paths.friend(o.number)}>Your friend picks it up</Button>;
      if (coming.isOffered && !coming.isComing)
        return (
          <Box gap={10}>
            <Button busy={coming.busy} onPress={coming.today}>
              I am coming today
            </Button>
            {coming.wrong ? <Wrong>{coming.wrong}</Wrong> : null}
            <T k="small" tone="soft" center>
              Then it is on your lock screen, with “I am here”.
            </T>
            <Box row gap={10}>
              {directions("soft")}
              {hereButton("soft")}
            </Box>
          </Box>
        );
      return (
        <Box row gap={10}>
          {isLastDay(o) && mayShip ? (
            <Button flex kind="soft" to={paths.ship(o.number)}>{`Ship, ${postage}`}</Button>
          ) : isLastDay(o) ? null : (
            directions("soft")
          )}
          {hereButton()}
        </Box>
      );
    case "expired":
      return waitsThere(o) ? (
        <Box gap={10}>
          {mayShip ? <Button to={paths.ship(o.number)}>{`Ship it, ${postage}`}</Button> : null}
          {o.friend ? (
            <Button kind="soft" to={paths.friend(o.number)}>
              Your friend picks it up
            </Button>
          ) : (
            <Button kind={mayShip ? "soft" : "main"} onPress={() => void imHere(o)}>
              I am here
            </Button>
          )}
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

/** Where to stand, in the words of the shop. Somebody new there would ring the bag up once more, so it also says that it is paid. */
function AtTheShop({ order: o }: { readonly order: Order }) {
  const where = whereToStand(o);
  const today = otherHours(o)?.note?.trim();
  if (!waitsThere(o)) return null;
  return (
    <Rows>
      {today ? (
        <Row icon="clock" sign="yellow" title={today} sub={`${w.shortShop(o.shop.name)}, today`} />
      ) : null}
      {where ? (
        <Row
          icon="shop"
          title={where.title}
          sub={[where.text, o.isTest ? "" : "It is paid."].filter(Boolean).join(" ") || undefined}
        />
      ) : null}
    </Rows>
  );
}

/** Lines below, by what the state of the order lets somebody do. */
function Below({ order: o }: { readonly order: Order }) {
  const steps = stepsOf(o);
  const stays = w.staysInTheShop(o);
  const best = isUnsafe(o) || stays ? undefined : o.items.find((i) => i.best && !i.stopped);
  const isWaiting = ["placed", "scheduled"].includes(o.status);
  const isPickup = o.get === "pickup" && !o.gotItAt && o.status !== "expired";
  const mayShip = o.allowed.includes("ship_instead") && o.shipInstead !== null;
  const timeline = <Timeline steps={steps} />;
  const bestDays = best?.best && best.roastedOn ? <Best item={best} today={o.today} /> : null;
  const paid = w.usd(o.money.totalCents);
  const wallet = useIntoWallet(o);
  const facts = (
    <>
      {wallet && isIphone ? <AppleButton onPress={wallet.add} /> : null}
      {wallet?.wrong ? <Wrong>{wallet.wrong}</Wrong> : null}
      <Rows>
        {wallet && !isIphone ? (
          <Row
            icon="wallet"
            sign="ink"
            title="Add to Google Wallet"
            onPress={wallet.add}
            busy={wallet.busy}
          />
        ) : null}
        {isPickup || o.status === "expired" ? (
          <Row
            icon="pin"
            title={o.shop.name}
            sub={[o.shop.address, openLine(o)].filter(Boolean).join(", ")}
            to={paths.directions(o.shop.slug)}
          />
        ) : null}
        {stays ? null : (isPickup && !(o.friend && o.status === "ready")) ||
          (o.status === "expired" && !o.friend) ? (
          <Row
            icon="person"
            sign="gray"
            title={o.friend ? "Your friend picks it up" : "A friend picks it up"}
            to={paths.friend(o.number)}
          />
        ) : null}
        {o.counterName && !o.gotItAt && !stays && o.counterName.says === null ? (
          <Row
            icon="talk"
            sign="yellow"
            title="How may they call you out?"
            sub="Not everybody there can read your name"
            to={paths.counterName(o.number)}
          />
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
        {o.status === "ready" && !stays ? <ShopIsClosed order={o} /> : null}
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
          ) : o.allowed.includes("undo_got_it") ? (
            <NotYet number={o.number} />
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
    </>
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
      {o.items.length > 1 || o.without.length > 0 || o.gift || o.regular ? <WhatsIn order={o} /> : null}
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

const openLine = (o: Order): string => lower(openText(o.shop, new Date(o.now)) ?? "");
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
      <BestBar rest={rest} best={best} fade={fadeAfter(best)} at={days(i.roastedOn, today)} words />
    </Card>
  );
}

function WhatsIn({ order: o }: { readonly order: Order }) {
  const notes = [
    ...(o.gift?.note ? [`“${o.gift.note}”`] : []),
    ...(o.without.length > 0 ? [w.notInIt(o.without)] : []),
  ];
  return (
    <Rows
      title={o.gift ? `For ${o.gift.to}` : "In this order"}
      inset={80}
      note={notes.length > 0 ? notes.join("\n") : undefined}
    >
      {o.items.map((i) => (
        <Row
          key={i.id}
          strong
          picture={<Thumb look={i.look} />}
          title={i.quantity > 1 ? `${i.quantity} ${w.shortCoffee(i.name)}` : w.shortCoffee(i.name)}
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

/** They pressed "I have my coffee" themselves, by mistake. For ten minutes it can be taken back. */
function NotYet({ number }: { readonly number: string }) {
  const { busy, wrong, giveBack } = useSayHere(number);
  return (
    <Box>
      <Row icon="help" sign="gray" title="I do not have it yet" busy={busy} onPress={() => void giveBack()} />
      {wrong ? (
        <Box px={16} pb={12}>
          <Wrong>{wrong}</Wrong>
        </Box>
      ) : null}
    </Box>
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
  const isPart = !o.gotItAt && o.status !== "shipped" && !w.staysInTheShop(o);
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
        // They still come for the rest of the order.
        const stayed = isPart ? "It stays in the shop" : `Roasted ${w.day(s.roastedOn, o.today)}`;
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
            sub={`${stayed}. ${isDanger ? "Read what to do" : "A new bag, or your money back"}`}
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

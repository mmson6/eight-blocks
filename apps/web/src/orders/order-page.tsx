import type { Order, OrderNow } from "@eightblocks/contracts";
import { bagOf, isUnderWay, meanwhileOf, neverLeft, placeOf } from "@eightblocks/core/live";
import {
  ButtonLink,
  type Fact,
  Facts,
  Figure,
  Icon,
  Inline,
  Muted,
  Note,
  P,
  Panel,
  SmallTitle,
  Split,
  Stack,
  Text,
  Timeline,
  Title,
  ToolTitle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { FC, ReactNode } from "react";
import { Totals } from "../bag/totals";
import { LookSoon } from "../browser/look-soon";
import { paths } from "../paths";
import { PlaceMap } from "../shop/map";
import { CoffeePhoto } from "../shop/picture";
import { AskFriend, BuyAgain, CancelOrder, ShopIsClosed } from "./act";
import { ChoiceForm, MovedButtons, WaitButtons } from "./choice-form";
import { ImHere, ReadableName, UndoGotIt } from "./counter";
import { directionsTo, type Star, starOf, stepsOf } from "./order-words";
import { nameOf, OrderCrumbs, Top } from "./top";
import { IntoWallet } from "./wallet";

/** One order (Web 3.1 to 3.4, 3.40 to 3.43). If something waits for an answer, the page is that question. */
export function OrderPage({
  order: o,
  answer,
  cancel,
}: {
  readonly order: Order;
  /** Chosen already in an email. Nothing happens before they press here. */
  readonly answer?: string | undefined;
  readonly cancel?: boolean;
}) {
  const { is } = placeOf(o.state);
  const over = is === "cancelled" || is === "refunded";
  const question = o.choice && o.choice.kind !== "moved" && o.choice.kind !== "not_ready";
  if (over || question) {
    // The money may be back, and the bag still stands in their kitchen.
    const danger = o.stops.filter((s) => s.kind === "safety" && !s.fineAgain);
    const untold = w.untoldDanger(o);
    return (
      <div className="narrow">
        <Stack gap={[24, 32]}>
          {danger.length > 0 ? <Stops order={o} stops={danger} /> : null}
          {untold ? (
            <Note kind="bad" title={untold.title} live={false}>
              {untold.text}
            </Note>
          ) : null}
          {over && openReports(o).length > 0 ? <OpenReports order={o} /> : null}
          {over ? <MoneyBack order={o} /> : <ChoiceForm order={o} answer={answer} />}
        </Stack>
      </div>
    );
  }
  return (
    <Stack gap={[10, 20]}>
      <OrderCrumbs order={o} />
      <Stack gap={[40, 72]}>
        <Stack gap={[24, 32]}>
          <Notes order={o} />
          {o.counterName?.says === null ? (
            <Panel>
              <ReadableName order={o} />
            </Panel>
          ) : null}
          {o.choice?.kind === "moved" ? (
            <Moved order={o} answer={answer} />
          ) : (
            <StarPart order={o} star={starOf(o)}>
              {o.choice ? <WaitButtons order={o} /> : <Buttons order={o} cancel={cancel ?? false} />}
            </StarPart>
          )}
        </Stack>
        <Timeline steps={stepsOf(o)} across />
        <Split
          width={380}
          gap={[36, 88]}
          side={
            <Stack gap={16}>
              {o.get === "pickup" && o.shop.at && isUnderWay(o.state) ? (
                <PlaceMap
                  className="map--order"
                  label={`Map: ${o.shop.name}`}
                  zoomButtons={false}
                  pins={[
                    { id: o.shop.id, at: o.shop.at, name: o.shop.name, label: w.shortShop(o.shop.name) },
                  ]}
                />
              ) : null}
              <Payment order={o} />
            </Stack>
          }
        >
          <Stack gap={[24, 40]}>
            <YourCoffee order={o} />
            <Below order={o} />
          </Stack>
        </Split>
      </Stack>
    </Stack>
  );
}

/** The day is the hero of every order page. */
export function StarPart({
  order: o,
  star,
  children,
}: {
  readonly order: Order;
  readonly star: Star;
  readonly children?: ReactNode;
}) {
  const photo = o.items.find((i) => i.photo)?.photo ?? null;
  return (
    <section className="star">
      <div className="star__words">
        <Stack gap={[4, 8]}>
          <Text strong tone="accent" size={[16, 17]} as="p">
            {star.state}
          </Text>
          <ToolTitle>{star.title}</ToolTitle>
        </Stack>
        {star.day ? (
          <span aria-hidden="true">
            <Figure size={[150, 250]}>{w.dayNumber(star.day)}</Figure>
          </span>
        ) : null}
        <Stack gap={[18, 22]}>
          {star.text ? (
            <P size={[16, 18]} style={{ maxWidth: 520 }}>
              {star.text}
            </P>
          ) : null}
          <div className="star__buttons">{children}</div>
        </Stack>
      </div>
      <CoffeePhoto photo={photo} name={o.items[0]?.name ?? ""} className="star__photo" first />
    </section>
  );
}

interface Props {
  readonly order: Order;
  readonly cancel: boolean;
}
const page = (o: Order, name: string, query = {}) => paths.order(o.number, name, query);

const AskUs = ({ order: o }: Props) => (
  <ButtonLink to={page(o, "talk")} look="second">
    Ask us
  </ButtonLink>
);
const Directions = ({ order: o, look }: { readonly order: Order; readonly look: "main" | "second" }) => (
  <ButtonLink to={directionsTo(o.shop)} look={look} outside className="grow-phone">
    Directions
  </ButtonLink>
);
/** The friend's page has the button then, and this one has not (App C.8). */
const Friend = ({ order: o }: { readonly order: Order }) =>
  o.isTest ? null : (
    <ButtonLink to={page(o, "friend")} look="second" className="grow-phone">
      {o.friend ? "Your friend picks it up" : "A friend picks it up"}
    </ButtonLink>
  );
const Ship = ({ order: o, says }: { readonly order: Order; readonly says: string }) =>
  o.allowed.includes("ship_instead") && o.shipInstead ? (
    <ButtonLink to={page(o, "ship")} look="second">
      {says}, {w.usd(o.shipInstead.cents)}
    </ButtonLink>
  ) : null;

/** Nothing of it leaves the shop, so there is one thing left to do. What was wrong with it stands on the next page. */
function ItStays(props: Props) {
  const { order: o } = props;
  const stop = w.openStop(o);
  return stop ? (
    <ButtonLink to={page(o, `stopped/${stop.id}`)} className="grow-phone">
      Choose
    </ButtonLink>
  ) : (
    <AskUs {...props} />
  );
}
const WaitsForFriend = ({ order: o, cancel }: Props) => (
  <>
    <AskFriend order={o} look={o.gift?.asked?.bounced ? "main" : "second"} />
    {o.allowed.includes("change") ? (
      <ButtonLink to={page(o, "change")} look="second">
        I know the address
      </ButtonLink>
    ) : null}
    <CancelOrder order={o} open={cancel} />
  </>
);
const NotRoasted = ({ order: o, cancel }: Props) => (
  <>
    {o.allowed.includes("change") ? (
      <ButtonLink to={page(o, "change")} look="second">
        Change this order
      </ButtonLink>
    ) : null}
    {o.get === "pickup" && o.roastOn === null && !o.friend && !o.isTest ? (
      <ImHere number={o.number} look="second" />
    ) : null}
    <CancelOrder order={o} open={cancel} />
    <IntoWallet order={o} />
    {o.replaces || o.isTest ? null : (
      <ButtonLink to={page(o, "receipt")} look="second">
        Receipt
      </ButtonLink>
    )}
  </>
);
const Roasted = ({ order: o }: Props) =>
  o.get === "pickup" ? (
    <>
      <Friend order={o} />
      <IntoWallet order={o} />
      <Ship order={o} says="Ship it instead" />
    </>
  ) : (
    <BuyAgain again={o.again} look="second" />
  );
const Ready = ({ order: o }: Props) => (
  <>
    {o.friend || o.isTest ? null : <ImHere number={o.number} />}
    <Directions order={o} look={o.friend || o.isTest ? "main" : "second"} />
    <Friend order={o} />
    <ButtonLink to={page(o, "code")} look="second" className="grow-phone">
      Show my code
    </ButtonLink>
    <IntoWallet order={o} />
  </>
);
const WithTheMail = ({ order: o }: Props) => (
  <>
    {o.box?.tracking ? (
      <ButtonLink to={w.tracking(o.box.tracking)} outside className="grow-phone">
        Track with USPS <Icon name="out" size={18} />
      </ButtonLink>
    ) : null}
    <BuyAgain again={o.again} look="second" grow />
  </>
);
/** We say that they have it. If they do not, this is where they tell us. */
function WithThem({ order: o }: Props) {
  const isNot =
    o.get === "shipping" ? (
      <ButtonLink to={page(o, "problem/missing")} look="second" className="grow-phone">
        {o.gift ? `${w.friendOf(o.gift)} does not have it` : "It is not here"}
      </ButtonLink>
    ) : o.allowed.includes("undo_got_it") ? (
      <UndoGotIt number={o.number} />
    ) : (
      <ButtonLink to={page(o, "problem/counter", { what: "given_to_someone_else" })} look="second">
        That was not me
      </ButtonLink>
    );
  return (
    <>
      <BuyAgain again={o.again} grow={o.get === "shipping"} />
      {o.gotItAt ? isNot : null}
    </>
  );
}
const NeverHadIt = ({ order: o }: Props) => <BuyAgain again={o.again} grow={o.get === "shipping"} />;
const StillThere = ({ order: o }: Props) => (
  <>
    {o.friend || o.isTest ? null : <ImHere number={o.number} />}
    <Ship order={o} says="Ship it to me" />
    <Directions order={o} look="second" />
  </>
);
const GivenAway = ({ order: o }: Props) => <BuyAgain again={o.again} />;
const None = () => null;

const BUTTONS: Readonly<Record<Exclude<OrderNow["is"], "asks" | "do_not_drink" | "new_time">, FC<Props>>> = {
  not_ready: AskUs,
  waits_for_address: WaitsForFriend,
  from_the_shelf: NotRoasted,
  in_a_roast: NotRoasted,
  roasted: Roasted,
  came_back: Roasted,
  ready: Ready,
  stays_in_shop: ItStays,
  on_its_way: WithTheMail,
  late_in_the_mail: WithTheMail,
  goes_back: WithTheMail,
  given_up: WithTheMail,
  with_them: WithThem,
  never_had_it: NeverHadIt,
  left_all_the_same: NeverHadIt,
  still_there: StillThere,
  given_away: GivenAway,
  cancelled: None,
  refunded: None,
};
function Buttons(props: Props) {
  const now = meanwhileOf(props.order.state);
  const These = BUTTONS[now.is === "new_time" || now.is === "do_not_drink" ? now.place.is : now.is];
  return <These {...props} />;
}

/** A batch did not turn out right, or nobody should drink it. */
const Stops = ({ order: o, stops }: { readonly order: Order; readonly stops: Order["stops"] }) => (
  <Stack gap={12}>
    {stops.map((s) => {
      const danger = s.kind === "safety" && !s.fineAgain;
      return (
        <Note
          key={s.id}
          kind={danger ? "bad" : "look"}
          title={w.stopTitle(s, w.whereItStayed(o, s))}
          live={false}
        >
          <span>
            {/* They still come for the rest of the order. */}
            {s.stayed || (neverLeft(o.state) && placeOf(o.state).is !== "stays_in_shop")
              ? "That one stays in the shop. "
              : `It is about the bags roasted ${w.day(s.roastedOn, o.today)}. `}
            <Inline to={paths.order(o.number, `stopped/${s.id}`)}>
              {danger ? "Read what to do" : `Choose ${w.newBags(s.bags)} or your money back`}
            </Inline>
          </span>
        </Note>
      );
    })}
  </Stack>
);

/** What somebody has to know before anything else on this page. */
function Notes({ order: o }: { readonly order: Order }) {
  const open = openReports(o);
  const stops = o.stops.filter((s) => s.choice === null || s.kind === "safety");
  const newBag = w.lastNewBag(o.newBags);
  const isOne = w.bagsIn(o.items) === 1;
  const isLost = placeOf(o.state).is === "waits_for_address" && o.gift?.asked?.bounced;
  const lost = isLost && o.gift?.asked ? { ...o.gift, email: o.gift.asked.email } : null;
  if (!o.isTest && !o.replaces && !newBag && !lost && open.length === 0 && stops.length === 0) return null;
  return (
    <Stack gap={12}>
      {o.isTest ? (
        <Note kind="look" title="This is a test order" live={false}>
          Nothing was paid, and no number counts it. It disappears after a day.
        </Note>
      ) : null}
      {stops.length > 0 ? <Stops order={o} stops={stops} /> : null}
      {lost ? (
        <Note kind="look" title={`Our email to ${w.friendOf(lost)} came back`} icon="mail" live={false}>
          {lost.email} does not work. Write to another address, or tell us yourself where it goes.
        </Note>
      ) : null}
      {newBag ? (
        <Note title={w.newBagIs(newBag)} icon="bag" live={false}>
          <Inline to={paths.order(newBag.number)}>
            {newBag.number}
            {newBag.state === "comes" && newBag.roastOn && newBag.roastOn >= o.today
              ? `, roasts ${w.day(newBag.roastOn, o.today)}`
              : ""}
          </Inline>
        </Note>
      ) : null}
      {o.replaces ? (
        <Note title={isOne ? "This is your new bag" : "These are your new bags"} icon="bag" live={false}>
          <span>
            There is nothing to pay. {isOne ? "It is" : "They are"} for{" "}
            <Inline to={paths.order(o.replaces)}>{o.replaces}</Inline>.
          </span>
        </Note>
      ) : null}
      <OpenReports order={o} />
    </Stack>
  );
}

const openReports = (o: Order) =>
  o.problems.filter((p) => !["approved", "closed", "declined"].includes(p.status));

/** What they told us, and nobody has decided yet. Also after the money went back: "A person calls you today" stays true. */
const OpenReports = ({ order: o }: { readonly order: Order }) =>
  openReports(o).map((p) => (
    <Note
      key={p.id}
      title={p.status === "waits_for_photo" ? "We still need a photo" : "We are looking at your report"}
      icon="mail"
      live={false}
    >
      <Inline to={paths.order(o.number, `report/${p.id}`)}>{w.problem(p.kind)}</Inline>
    </Note>
  ));

function YourCoffee({ order: o }: { readonly order: Order }) {
  const { today } = o;
  const zone = o.shop.timeZone;
  const one = o.items.length === 1 ? o.items[0] : undefined;
  const now = meanwhileOf(o.state);
  const { is } = placeOf(o.state);
  // Whoever gets a gift says how it is ground.
  const ground = (i: Order["items"][number]) => (is === "waits_for_address" ? "" : `, ${w.grind(i.grind)}`);
  const sizeOf = (i: Order["items"][number]) =>
    `${i.quantity > 1 ? `${w.count(i.quantity, "bag")} of ${i.size}` : i.size}${ground(i)}`;
  const hours = w.doorLines(o.shop, today);
  const rows: Fact[] = [
    ...(one
      ? ([
          ["Coffee", one.name],
          ["Size", sizeOf(one)],
          one.best && !w.besideStopped(one)
            ? ["Tastes best", `${w.monthDay(one.best.from)} to ${w.monthDay(one.best.until)}`]
            : null,
        ] satisfies Fact[])
      : o.items.map(
          (i): Fact => [
            i.name,
            <>
              {sizeOf(i)}
              {w.besideStopped(i) || i.best ? (
                <>
                  <br />
                  {w.besideStopped(i) ??
                    (i.best && `Best ${w.monthDay(i.best.from)} to ${w.monthDay(i.best.until)}`)}
                </>
              ) : null}
            </>,
          ],
        )),
    ...o.without.map(
      (x): Fact => [
        "Not in it anymore",
        `${x.quantity > 1 ? `${x.quantity} ` : ""}${x.name}, ${x.size}. The money went back`,
      ],
    ),
    o.get === "pickup" && is !== "never_had_it"
      ? [
          o.gotItAt ? "Picked up at" : "Pick up at",
          <>
            {o.shop.address}
            {o.gotItAt
              ? null
              : hours.map((h) => (
                  <span key={h}>
                    <br />
                    {h}
                  </span>
                ))}
            {!o.gotItAt && o.shop.pickupNote ? (
              <>
                <br />
                {o.shop.pickupNote}
              </>
            ) : null}
          </>,
        ]
      : null,
    o.get === "shipping" && o.shipTo && isUnderWay(o.state)
      ? [
          "Ship to",
          <>
            {o.shipTo.recipient}
            <br />
            {o.shipTo.street
              ? `${[o.shipTo.street, o.shipTo.unit].filter(Boolean).join(", ")}, ${o.shipTo.city} ${o.shipTo.postalCode}`
              : `${o.shipTo.city}, ${o.shipTo.region}`}
          </>,
        ]
      : null,
    o.gift
      ? [
          "A gift",
          <>
            For {o.gift.to}, with your card and no price
            {o.gift.note ? (
              <>
                <br />“{o.gift.note}”
              </>
            ) : null}
          </>,
        ]
      : null,
    is === "waits_for_address" && o.gift?.asked ? ["We wrote to", o.gift.asked.email] : null,
    o.allowed.includes("cancel") && o.changeUntil
      ? ["Cancel until", w.dayAndTime(o.changeUntil, zone, today)]
      : null,
    o.friend && isUnderWay(o.state)
      ? [
          "Picked up by",
          <Inline key="friend" to={paths.order(o.number, "friend")}>
            {o.friend.email ?? "A friend with a link"}
          </Inline>,
        ]
      : null,
    o.regular
      ? [
          "Comes",
          <Inline key="regular" to={paths.regular(o.regular.id)}>
            {w.sentence(w.everyWeeks(o.regular.everyWeeks))}
          </Inline>,
        ]
      : null,
    is === "ready" && o.holdUntil ? ["Held until", w.day(o.holdUntil, today)] : null,
    now.is === "not_ready" && now.chooseFrom && !o.choice
      ? [
          "If it takes longer",
          `From ${w.deadline(now.chooseFrom, zone, today)}, you choose: wait, or all your money back`,
        ]
      : null,
    ["Order", o.number],
  ];
  return (
    <Stack gap={18} as="section">
      <Title>{o.gift ? "Your gift" : "Your coffee"}</Title>
      <Facts rows={rows} />
    </Stack>
  );
}

/** Below the facts: when something is not as it should be. */
function Below({ order: o }: { readonly order: Order }) {
  if (o.isTest) return null;
  const waits = bagOf(o.state) === "to_come" && meanwhileOf(o.state).is !== "not_ready";
  const { is } = placeOf(o.state);
  const nobodyCame = is === "still_there" || is === "given_away";
  const asks = o.askAbout ? (
    <Panel>
      <Stack gap={12}>
        <SmallTitle as="h2">One question</SmallTitle>
        <P>Would you buy it again? One tap. The roaster sees totals only, never who.</P>
        <div>
          <ButtonLink to={paths.order(o.number, "again")} look="second">
            Answer
          </ButtonLink>
        </div>
      </Stack>
    </Panel>
  ) : null;
  return (
    <>
      {asks}
      <div className="row row--wrap" style={{ gap: 10 }}>
        {waits ? (
          <ButtonLink to={paths.order(o.number, "talk")} look="second">
            I have a question
          </ButtonLink>
        ) : (
          <ButtonLink
            to={nobodyCame ? paths.order(o.number, "talk") : paths.order(o.number, "problem")}
            look="second"
          >
            {nobodyCame ? "Something went wrong" : "Something is wrong"}
          </ButtonLink>
        )}
        {is === "ready" ? <ShopIsClosed order={o} /> : null}
        {o.talkId && !waits ? (
          <ButtonLink to={paths.order(o.number, "talk")} look="second">
            Our conversation
          </ButtonLink>
        ) : null}
        {waits || o.replaces || o.isTest ? null : (
          <ButtonLink to={paths.order(o.number, "receipt")} look="second">
            Receipt
          </ButtonLink>
        )}
      </div>
    </>
  );
}

function Payment({ order: o }: { readonly order: Order }) {
  const { money, payment } = o;
  if (o.replaces) {
    return (
      <Panel>
        <Stack gap={8}>
          <SmallTitle as="h2">Payment</SmallTitle>
          <P>Nothing to pay. It comes for an order that went wrong.</P>
        </Stack>
      </Panel>
    );
  }
  const toTheCard = o.refunds.filter((r) => r.status !== "failed");
  const back = toTheCard.reduce((n, r) => n + r.amountCents, 0);
  return (
    <Panel>
      <Stack gap={12}>
        <SmallTitle as="h2">Payment</SmallTitle>
        <Totals
          orders={[
            {
              shop: o.shop,
              get: o.get,
              coffeeCents: money.coffeeCents,
              discountCents: money.discountCents,
              points: money.points,
              pointsCents: money.pointsCents,
              shippingCents: money.shippingCents,
              taxCents: money.taxCents,
            },
          ]}
          total={money.totalCents}
          label={o.isTest ? "It would cost" : "Paid"}
        />
        {back > 0 ? (
          <Text as="p" size={15}>
            {w.usd(back)} {toTheCard.every((r) => r.statementBy < o.today) ? "went back" : "goes back"}{" "}
            {w.toCard(payment.card)}
          </Text>
        ) : null}
        {w.closedCard(o).map((line) => (
          <Text key={line} as="p" size={15}>
            {line}
          </Text>
        ))}
        <Muted as="p" size={13}>
          {payment.withShops.length > 0
            ? `Part of one payment of ${w.usd(payment.totalCents)}${payment.card ? ` on ${payment.card}` : ""}`
            : payment.card
              ? `Paid with ${payment.card}`
              : ""}
        </Muted>
      </Stack>
    </Panel>
  );
}

/** The shop moved its roast (Web 3.19). Saying nothing is a "yes", but only once. */
function Moved({ order: o, answer }: { readonly order: Order; readonly answer?: string | undefined }) {
  const c = o.choice;
  if (!c) return null;
  const zone = o.shop.timeZone;
  const shop = w.shortShop(o.shop.name);
  const day = c.roastOn ?? o.roastOn ?? o.today;
  const moved = o.items.filter((i) => c.coffees.includes(i.name));
  const says = w.roastsNow({
    moved: moved.map((i) => i.name),
    isAll: moved.length === o.items.length,
    on: day,
    today: o.today,
    timeZone: zone,
    ready: o.get === "pickup" ? c.pickupFrom : null,
    arrives: o.get === "shipping" ? o.arrives : null,
  });
  const second = c.withoutAnswer === "refund";
  const until = w.dayAndTime(c.answerBy, zone, o.today);
  return (
    <Stack gap={[28, 48]}>
      <StarPart
        order={o}
        star={{
          state: `New date from ${shop}`,
          title: `Now roasts ${w.longDay(day)}`,
          day,
          text: [
            c.shopSays,
            says,
            second ? "It moved for the second time, so please tell us." : "You do not have to do anything.",
          ]
            .filter(Boolean)
            .join(" "),
        }}
      >
        <MovedButtons order={o} answer={answer} />
      </StarPart>
      <Muted as="p">
        {second
          ? `We need your yes until ${until}. Without it your money goes back by itself.`
          : `You can still take the refund until ${until}. If the day moves a second time, we need your yes. Without it your money goes back by itself.`}
      </Muted>
    </Stack>
  );
}

/** "Where is my refund?" (Web 3.22) */
function MoneyBack({ order: o }: { readonly order: Order }) {
  const zone = o.shop.timeZone;
  const back = o.refunds.filter((r) => r.status !== "failed");
  const total = back.reduce((n, r) => n + r.amountCents, 0);
  const last = back.at(-1);
  const closed = w.closedCard(o);
  if (!last) {
    return (
      <Stack gap={[28, 44]}>
        <Top small={nameOf(o)} title="This order was cancelled">
          {o.replaces
            ? `It was for ${o.replaces}, and free. The money for that one goes back to your card.`
            : closed.length > 0
              ? closed.join(" ")
              : "There is nothing to pay."}
        </Top>
        <div className="row row--wrap" style={{ gap: 12 }}>
          <ButtonLink to={o.replaces ? paths.order(o.replaces) : paths.orders} full="phone">
            {o.replaces ? "Open the first order" : "Back to my orders"}
          </ButtonLink>
        </div>
      </Stack>
    );
  }
  // The bank has it at once. On the statement it stands days later, and we never see that day.
  const arrived = last.statementBy < o.today;
  const sent = last.status !== "waiting";
  const at = (m: string) => w.dayAndTime(m, zone, o.today);
  const by = w.day(last.statementBy, o.today);
  const mine = last.reason === "cancelled" || last.reason === "customer_cancelled";
  return (
    <Stack gap={[28, 44]}>
      <Top
        small={nameOf(o)}
        title={arrived ? `${w.usd(total)} went back` : `${w.usd(total)} is on its way back`}
      >
        {w.sentence(w.toCard(o.payment.card))}.
      </Top>
      {sent ? null : <LookSoon />}
      <Timeline
        steps={[
          {
            name: mine
              ? "You cancelled"
              : last.reason === "gift_unanswered" && o.gift
                ? `${w.friendOf(o.gift)} did not answer`
                : "The order ended",
            detail: at(last.at),
            state: "done",
          },
          {
            name: "We sent it to your bank",
            detail: sent ? at(last.at) : "In a few minutes",
            state: sent ? "done" : "next",
          },
          {
            name: "On your statement",
            detail: arrived ? `Since ${by}, at the latest` : `By ${by}. Your bank decides the day`,
            state: arrived ? "done" : sent ? "next" : "later",
          },
        ]}
      />
      {closed.length > 0 ? (
        closed.map((line) => <P key={line}>{line}</P>)
      ) : (
        <P>Is the card closed? The money still goes to that bank, and they pass it on to you.</P>
      )}
      <div className="row row--wrap" style={{ gap: 12 }}>
        {o.isGuest ? (
          <BuyAgain again={o.again} label="Order something else" />
        ) : (
          <ButtonLink to={paths.orders} full="phone">
            Back to my orders
          </ButtonLink>
        )}
        <ButtonLink to={paths.order(o.number, "problem/payment")} look="second" full="phone">
          {arrived ? "It is not there" : `It is after ${w.longDay(last.statementBy).split(", ")[1]}`}
        </ButtonLink>
      </div>
    </Stack>
  );
}

import type { ShopOrder, Work } from "@eightblocks/contracts";
import { ButtonLink, Figure, Muted, Note, Panel, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { CancelLabel, FromShelf, ItIsReady, RoastTest, UndoHandOver } from "./buttons";
import { type BagsToHandOver, HandOver } from "./hand-over";
import { BagIsWrong, StillHere } from "./what-happened";

// The first thing on the page of one order (Web 7.8, 7.20): where it stands, and the one thing to do now.

interface Props {
  readonly work: Work;
  readonly order: ShopOrder;
  /** From the code on the customer's screen. */
  readonly code?: string | undefined;
}

const Card = ({
  state,
  day,
  text,
  children,
}: {
  readonly state: string;
  readonly day: string;
  readonly text?: ReactNode;
  readonly children?: ReactNode;
}) => (
  <Panel as="section">
    <Stack gap={14}>
      <Stack gap={6}>
        <Text strong tone="accent" size={14}>
          {state}
        </Text>
        <Figure size={28}>{day}</Figure>
        {text ? <Text size={15}>{text}</Text> : null}
      </Stack>
      {children ? <div className="bar__actions">{children}</div> : null}
    </Stack>
  </Panel>
);

/** What somebody reads before they hand it over. */
export const forCounter = (o: ShopOrder): BagsToHandOver => ({
  number: o.number,
  name: w.shortName(o.name),
  coffees: w.bagsOnList(w.thatGo(o.items)),
  staysHere: w.staysHere(o.items),
  whyItStays: w.whyItStays(o.items),
  detail: [
    w.sentence(w.list([...new Set(o.items.map((i) => w.grind(i.grind)))])),
    o.roastedOn ? `roasted ${w.day(o.roastedOn, o.today)}` : null,
  ]
    .filter(Boolean)
    .join(", "),
  alsoCalled: o.sameName,
});

const day = (o: ShopOrder, on: string): string => w.day(on, o.today);
const at = ({ work, order }: Props, moment: string): string =>
  w.dayAndTime(moment, work.timeZone, order.today);

export function WhereItStands(props: Props) {
  const { order: o } = props;
  const isOver = o.status === "cancelled" || o.status === "refunded";
  const isReplaced = o.status === "fulfilled" && w.theyGet(o) !== null;
  if (w.isAllStopped(o.items) && !isOver && !isReplaced) return <Stopped {...props} />;
  const isBack = o.box?.status === "returned";
  if (o.asks && o.asks.chosen === null && !isBack) return <WeAsked {...props} asks={o.asks} />;
  switch (o.status) {
    case "placed":
    case "scheduled":
      if (o.gift?.waits && o.status === "placed") return <WaitsForFriend {...props} to={o.gift.to} />;
      return o.roastOn ? <InARoast {...props} on={o.roastOn} /> : <FromTheShelf {...props} />;
    case "roasted":
      if (isBack) return <CameBack {...props} />;
      return o.get === "pickup" ? <RoastedForPickup {...props} /> : <RoastedForTheMail {...props} />;
    case "ready":
      return <OnTheShelf {...props} />;
    case "shipped":
      return <WithTheMail {...props} />;
    case "fulfilled":
      return <TheyHaveIt {...props} />;
    case "expired":
      return <NobodyCame {...props} />;
    default:
      return <Over {...props} />;
  }
}

// ---- The buttons. Each of them is only there if the server takes it. ----

const Give = ({ work, order: o, code }: Props) =>
  o.can.includes("hand_over") ? (
    <HandOver
      shop={work.slug}
      order={forCounter(o)}
      needsCode={o.needsCode}
      look={o.status === "ready" || o.status === "expired" ? "main" : "second"}
      small={false}
      full="phone"
      code={code}
      open={code !== undefined}
    />
  ) : null;
const Ready = ({ work, order: o }: Props) =>
  o.can.includes("mark_ready") ? <ItIsReady shop={work.slug} number={o.number} /> : null;
const Label = ({ work, order: o }: Props) =>
  o.can.includes("print_label") ? (
    <ButtonLink to={paths.shop(work.slug, "labels")} full="phone">
      {o.asks?.chosen === "ship" ? "Print the new label" : "Print the label"}
    </ButtonLink>
  ) : null;
const Wrong = ({ work, order: o }: Props) =>
  o.can.includes("bag_wrong") && !o.isTest ? <BagIsWrong shop={work.slug} order={o} /> : null;

// ---- One for each place where it can stand ----

const Stopped = ({ order: o }: Props) => (
  <Note kind="bad" title="Its roast was stopped">
    <span>
      {o.status === "fulfilled" || o.status === "shipped"
        ? null
        : "Please do not hand it over and do not ship it. "}
      {w.wantsForIt(o)}.
    </span>
  </Note>
);

function WeAsked({ asks, ...props }: Props & { readonly asks: NonNullable<ShopOrder["asks"]> }) {
  const { work, order: o } = props;
  const isOnItsWay = asks.kind === "returned" ? "The box is on its way back to you. " : "";
  return (
    <Card
      state={`We asked ${w.decides(o)} what to do`}
      day={`Answer by ${w.deadline(asks.answerBy, work.timeZone, o.today)}`}
      text={`${isOnItsWay}${w.askedThem(asks)}. ${w.ifSilent(asks)}.`}
    >
      <Ready {...props} />
      <Give {...props} />
    </Card>
  );
}

const WaitsForFriend = ({ order: o, to }: Props & { readonly to: string }) => (
  <Card
    state="A gift that waits for an address"
    day={o.roastOn ? day(o, o.roastOn) : "Not in a roast yet"}
    text={`Please do not roast for it yet. It is in this roast if ${w.firstName(to)} says where it goes before orders close. Otherwise it moves to the next one by itself.`}
  />
);

function InARoast({ on, ...props }: Props & { readonly on: string }) {
  const { work, order: o } = props;
  const isLate = on < o.today;
  const pickup = o.pickupFrom
    ? `${o.pickupFrom < o.now ? "Promised for" : "Pickup from"} ${at(props, o.pickupFrom)}`
    : undefined;
  const leaves = o.leavesOn ? w.boxLeaves(o.leavesOn, o.today) : undefined;
  return (
    <Card
      state={isLate ? "Late" : on === o.today ? "In today’s roast" : "In the next roast"}
      day={day(o, on)}
      text={
        isLate
          ? "Was it roasted? Then press the button on the roast plan. If not, choose a new day there."
          : o.get === "pickup"
            ? pickup
            : leaves
      }
    >
      {o.can.includes("roast_test") ? (
        <RoastTest shop={work.slug} number={o.number} />
      ) : (
        <ButtonLink look={isLate ? "main" : "second"} small to={paths.shop(work.slug, `roasts/${on}`)}>
          Roast plan
        </ButtonLink>
      )}
      {o.can.includes("from_shelf") ? <FromShelf shop={work.slug} number={o.number} /> : null}
    </Card>
  );
}

const theyHear = (o: ShopOrder): string =>
  o.get === "pickup"
    ? `${w.decides(o)} gets an email the moment you say that it is ready.`
    : `${w.decides(o)} gets a tracking link when USPS scans the box.`;

function FromTheShelf(props: Props) {
  const { order: o } = props;
  const leaves = o.leavesOn && o.leavesOn !== o.today ? w.boxLeaves(o.leavesOn, o.today) : "Goes out today";
  return (
    <Card state="From your shelf" day={o.get === "pickup" ? "Set it aside today" : leaves} text={theyHear(o)}>
      <Ready {...props} />
      <Label {...props} />
      <Give {...props} />
    </Card>
  );
}

const roastedOn = (o: ShopOrder): string => (o.roastedOn ? `Roasted ${day(o, o.roastedOn)}` : "Roasted");

const RoastedForPickup = (props: Props) => (
  <Card state="Roasted. Set it aside" day={roastedOn(props.order)} text={theyHear(props.order)}>
    <Ready {...props} />
    <Give {...props} />
  </Card>
);

function RoastedForTheMail(props: Props) {
  const { work, order: o } = props;
  const [state, text] = !o.box
    ? ["Ready to ship", "One padded mailer or box, and the label goes on it."]
    : o.box.printedAt
      ? [
          "The label is printed",
          "Drop it off, or put it out with the mail. Customers hear it when USPS scans the box.",
        ]
      : [
          "The label is on its way",
          "We have asked USPS for it. It stands with the other labels as soon as it is there.",
        ];
  return (
    <Card state={state ?? ""} day={roastedOn(o)} text={text}>
      <Label {...props} />
      {o.can.includes("cancel_label") ? <CancelLabel shop={work.slug} number={o.number} /> : null}
    </Card>
  );
}

const OnTheShelf = (props: Props) => (
  <Card
    state="Waiting for pickup"
    day={props.order.holdUntil ? `Until ${day(props.order, props.order.holdUntil)}` : "It is at the counter"}
    text={props.order.readyAt ? `Ready since ${at(props, props.order.readyAt)}` : undefined}
  >
    <Give {...props} />
    <Wrong {...props} />
  </Card>
);

function WithTheMail({ order: o }: Props) {
  const instead = w.theyGet(o);
  const isComingBack = w.comesBack(o);
  const late = w.lateBox(o);
  const arrives =
    o.arrives && !isComingBack ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "With USPS";
  const isLate = late?.now
    ? `Late. It arrives ${day(o, late.now)} now`
    : late && `${w.daysLate(late.days)}${instead ? "" : ". We look for it"}`;
  return (
    <Card
      state={isComingBack ? "On its way back to you" : (instead ?? "On its way")}
      day={isLate ?? arrives}
      text={o.box?.news}
    >
      {o.box?.tracking ? (
        <ButtonLink look="second" small to={w.tracking(o.box.tracking)} outside>
          Track with USPS
        </ButtonLink>
      ) : null}
    </Card>
  );
}

function TheyHaveIt(props: Props) {
  const { work, order: o } = props;
  const first = w.decides(o);
  const instead = w.theyGet(o);
  const has = w.whoHasIt(o);
  if (has)
    return (
      <Card
        state={has === "somebody" ? "Somebody else picked it up" : "It was not there"}
        day={instead ?? w.WHY_NOBODYS.money_back}
        text={
          has === "nobody" ? `USPS says that it was delivered, and ${first} does not have it.` : undefined
        }
      />
    );
  const given = o.history.findLast((h) => ["handed_over", "got_it", "delivered"].includes(h.what));
  if (!given)
    return instead ? (
      <Card state="Replaced" day={instead} text="These bags stay with you." />
    ) : (
      <Card state={o.get === "pickup" ? "Picked up" : "Delivered"} day="Done" />
    );
  return (
    <Card
      state={o.get === "pickup" ? "Picked up" : "Delivered"}
      day={at(props, given.at)}
      text={w.handedBy(given, first)}
    >
      {o.can.includes("undo_hand_over") && o.undoUntil ? (
        <>
          <UndoHandOver shop={work.slug} number={o.number} />
          <Muted size={14}>Until {w.time(o.undoUntil, work.timeZone)}</Muted>
        </>
      ) : null}
      {o.can.includes("still_here") ? <StillHere shop={work.slug} order={o} /> : null}
      <Wrong {...props} />
    </Card>
  );
}

function NobodyCame(props: Props) {
  const { order: o } = props;
  const isKept = o.keptUntil && o.keptUntil >= o.today;
  const mayCome = o.can.includes("hand_over")
    ? ` ${w.decides(o)} may still come for it, or pay to have it mailed.`
    : "";
  return (
    <Card
      state="Nobody came"
      day={isKept && o.keptUntil ? `Please keep it until ${day(o, o.keptUntil)}` : "It is yours now"}
      text={`The order is closed${o.replaces ? "" : ", and you are paid"}.${mayCome}`}
    >
      <Give {...props} />
      <Label {...props} />
    </Card>
  );
}

const Over = ({ order: o }: Props) =>
  o.status === "cancelled" ? (
    <Card state="Cancelled" day="Nothing to do" />
  ) : (
    <Card
      state="The money went back"
      day="This order is over"
      text={
        o.money && o.money.receiveCents > 0 ? "The money is on us. You are paid all the same." : undefined
      }
    />
  );

/** The mail brought the box back. Either it goes out once more, or it waits at the counter, or nobody has said yet. */
function CameBack(props: Props) {
  const { work, order: o } = props;
  const first = w.decides(o);
  const chosen = o.asks?.kind === "returned" ? o.asks.chosen : null;
  const [what, then] =
    chosen === "ship"
      ? ["Send it again", `${first} chose that, and the new postage is paid.`]
      : chosen === "pick_up" || o.get === "pickup"
        ? [`It waits here for ${first}`, "Set it aside at the counter, then say that it is ready."]
        : [
            `${first} has not chosen yet`,
            o.asks?.withoutAnswer === "pick_up"
              ? "We asked whether it goes out again or waits at your counter. Please keep it."
              : "We asked whether it goes out again. Please keep it.",
          ];
  return (
    <Card
      state="The box came back"
      day={what ?? ""}
      text={`${o.box?.news ? `USPS: ${o.box.news}. ` : ""}${then} It costs you nothing.`}
    >
      <Label {...props} />
      <Ready {...props} />
      <ButtonLink look="second" full="phone" to={paths.shop(work.slug, `orders/${o.number}/damaged`)}>
        The bags are damaged
      </ButtonLink>
    </Card>
  );
}

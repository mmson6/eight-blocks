import {
  ApiError,
  type Checkout,
  type CheckoutOrder,
  getCheckout,
  home,
  listOrders,
} from "@eightblocks/contracts";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { useGo, useGoInstead } from "@eightblocks/phone/kit/go";
import { Icon } from "@eightblocks/phone/kit/icon";
import { TroubleCard, troubleOf } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { type Href, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";
import { changeBag, EMPTY } from "../bag/bag";
import { gift } from "../gift/typed";
import { useGuestPhone } from "../me/this-phone";
import { noteDate, pickUpDate } from "../orders/pick-up-date";
import { paths } from "../paths";
import type { CalendarDate } from "../platform/calendar";
import { Started } from "../regular/started";
import { Turning } from "./paying-now";
import { checkout } from "./state";

/** After "Pay" (App 4.21, 4.22, 4.29): the days that matter now, or that we are still looking. */
export function DoneScreen() {
  const { checkout: id, from } = useLocalSearchParams<{ checkout: string; from?: string }>();
  const page = useAsk(getCheckout, { params: { id } }, { fresh: 0, every: 2 });
  const c = page.data;
  const isPaid = c?.status === "paid";
  // One coffee by itself, for every two weeks or for a friend, was never in the bag.
  const wasBag = isPaid && !c.regular && !c.gift;
  useEffect(() => {
    if (!isPaid) return;
    if (wasBag) changeBag(() => EMPTY);
    gift.reset();
    checkout.reset();
    void renew(home, listOrders);
  }, [isPaid, wasBag]);

  if (isPaid) return c.regular ? <Started checkout={c} regular={c.regular} /> : <Paid checkout={c} />;
  // Without a signal we ask again. Everything else is a real answer.
  const isGone = page.error instanceof ApiError && page.error.code === "not_found";
  if (isGone && !c)
    return (
      <Page leave="close" home={paths.today}>
        <TroubleCard trouble={troubleOf(page.error)} again={() => void page.refetch()} />
      </Page>
    );
  if (c && (c.status !== "open" || !c.paying)) return <NotPaid from={from} />;
  return <StillLooking onLook={() => void page.refetch()} busy={page.isFetching} />;
}

function Paid({ checkout: c }: { readonly checkout: Checkout }) {
  useGuestPhone(c);
  const go = useGo();
  const router = useRouter();
  const orders = [...c.orders].sort((a, b) => ((a.roastOn ?? "0") < (b.roastOn ?? "0") ? -1 : 1));
  const title = c.gift?.waits
    ? `We wrote to ${w.firstName(c.gift.to)}.`
    : orders.some((o) => o.roastOn)
      ? "You are in the next roast."
      : "It is waiting for you.";
  const leave = () => router.dismissTo(paths.today);
  const dates = orders.flatMap((o) => (o.get === "pickup" ? (pickUpDate(o) ?? []) : []));
  return (
    <Page
      leave="none"
      tall
      footer={
        c.hasAccount ? (
          <>
            <Button onPress={leave}>Done</Button>
            {dates[0] ? (
              <Button
                kind="plain"
                onPress={() =>
                  dates.length > 1 ? go(paths.calendar(c.id)) : void noteDate(dates[0] as CalendarDate)
                }
              >
                {dates.length > 1 ? "Add the dates to my calendar" : "Add the date to my calendar"}
              </Button>
            ) : null}
          </>
        ) : (
          <>
            <Button onPress={() => go(paths.signin("/orders", c.email))}>Keep it in an account</Button>
            <Button kind="plain" onPress={leave}>
              Not now
            </Button>
          </>
        )
      }
    >
      <Box gap={16}>
        <CheckSign />
        <Box gap={4}>
          <T k="h1" style={{ fontSize: byOs(36, 34), lineHeight: byOs(40, 38) }}>
            {title}
          </T>
          {c.email ? <T tone="soft">{`Receipt sent to ${c.email}`}</T> : null}
          {c.mayCorrectEmail ? (
            <Press to={paths.correctEmail(c.id)} style={{ minHeight: 44, justifyContent: "center" }}>
              <T k="row" tone="link">
                Not right? Correct it
              </T>
            </Press>
          ) : null}
        </Box>
      </Box>
      <Box gap={12}>
        {orders.map((o) => (
          <OneDay key={o.number} order={o} today={c.today} waits={c.gift?.waits ?? false} />
        ))}
      </Box>
      {c.friend ? (
        <T k="small" tone="soft">
          {`${c.friend.from || "Your friend"} and you get ${w.count(c.friend.points, "point")} each, when you have your coffee.${c.hasAccount ? "" : " Yours need an account."}`}
        </T>
      ) : null}
    </Page>
  );
}

export function CheckSign() {
  const { c } = useLook();
  return (
    <Box w={56} h={56} round={28} bg={c.blue} at="center" spread="center">
      <Icon name="check" size={30} color={c.onBlue} stroke={2.4} />
    </Box>
  );
}

/** One order of a payment: its day on the color of its coffee. */
function OneDay({
  order: o,
  today,
  waits,
}: {
  readonly order: CheckoutOrder;
  readonly today: string;
  readonly waits: boolean;
}) {
  const { large } = useLook();
  const field = fieldOf(o.look.color);
  const zone = o.shop.timeZone;
  const day = o.roastOn ?? o.roastedOn ?? today;
  const next = waits
    ? "Once they have said where it goes"
    : o.get === "shipping"
      ? o.arrives
        ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}`
        : "We write when it leaves"
      : o.roastOn && o.pickupFrom
        ? `Pick up from ${w.deadline(o.pickupFrom, zone, today)}`
        : "We write when it is set aside for you";
  return (
    <On field={field}>
      <Press
        feel="card"
        to={paths.order(o.number)}
        round={byOs(28, 24)}
        style={{ backgroundColor: field.field, overflow: "hidden", minHeight: 160 }}
      >
        <View style={{ position: "absolute", right: 14, bottom: -34 }}>
          <BagPicture look={o.look} height={190} />
        </View>
        <Box p={20} gap={large ? 12 : 8} style={{ width: "64%" }}>
          <T k="dateLarge" style={{ fontSize: 74, lineHeight: 64 }} aria-hidden>
            {w.dayNumber(day)}
          </T>
          <Box>
            <T k="row" w={700}>
              {o.roastOn ? `Roasts ${w.when(o.roastOn, today)}` : `Roasted ${w.when(day, today)}`}
            </T>
            <T k="small" tone="soft">
              {next}
            </T>
          </Box>
        </Box>
      </Press>
    </On>
  );
}

function StillLooking({ onLook, busy }: { readonly onLook: () => void; readonly busy: boolean }) {
  const router = useRouter();
  return (
    <Page
      leave="none"
      tall
      footer={
        <>
          <Button onPress={onLook} busy={busy}>
            Check now
          </Button>
          <Button kind="plain" onPress={() => router.dismissTo(paths.today)}>
            Close, and tell me
          </Button>
        </>
      }
    >
      <Box flex at="center" spread="center" gap={24}>
        <Turning look={undefined} />
        <Box gap={10} at="center">
          <T k="heroSmall" center>
            We are checking your payment
          </T>
          <T k="body" tone="soft" center>
            Please do not pay again. If it went through, your order shows up here by itself, usually within a
            minute.
          </T>
        </Box>
      </Box>
    </Page>
  );
}

function NotPaid({ from }: { readonly from: string | undefined }) {
  const router = useRouter();
  const goInstead = useGoInstead();
  if (from)
    return (
      <Page
        leave="none"
        title="The payment did not go through"
        footer={
          <>
            <Button onPress={() => goInstead(from as Href)}>Try again</Button>
            <Button kind="plain" onPress={() => router.dismissTo(paths.today)}>
              Not now
            </Button>
          </>
        }
      >
        <T k="body" tone="soft">
          You have not been charged.
        </T>
      </Page>
    );
  return (
    <Page
      leave="none"
      title="The payment did not go through"
      footer={
        <>
          <Button onPress={() => router.replace(paths.checkout)}>Try again</Button>
          <Button kind="plain" onPress={() => router.replace(paths.bag)}>
            Back to my bag
          </Button>
        </>
      }
    >
      <T k="body" tone="soft">
        You have not been charged. Your bag is still here.
      </T>
    </Page>
  );
}

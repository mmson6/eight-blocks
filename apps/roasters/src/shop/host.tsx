import { OpensItself } from "@eightblocks/phone/kit/go";
import { say } from "@eightblocks/phone/kit/say";
import { useAwake } from "@eightblocks/phone/platform/steady";
import { type ReactNode, useEffect, useRef } from "react";
import { View } from "react-native";
import { AboveThePages } from "../counter/above";
import { StandsAtItsPlace } from "../counter/its-place";
import { usePageStaysOn } from "../counter/stays-on";
import { touched, untouchedFor, useTurnsDark } from "../counter/touch";
import { closeEverything, useOpensBeside } from "../kit/beside";
import { useNow } from "../kit/clock";
import { sendReceipts } from "../numbers/receipts-later";
import { usePrintsSold } from "../print/sold-by-itself";
import { sendLeft } from "../taps/leaves";
import { useSendsOnLeaving } from "../taps/on-its-own";
import { sendWaiting } from "../taps/queue";
import { useTheirTimeEnds } from "../team/acting";
import { useWork } from "../today/work";
import { useNewVersion } from "./new-version";
import { beat, keepAsking, serverNow } from "./pulse";
import { ShopIsHere, useShop, useWhether } from "./shop";
import { useTablet } from "./tablet";
import { useHowItIs, useTabletState } from "./tablet-state";
import { useRemembersWhere } from "./was-at";

/** Stands around all pages, so that the app knows when somebody has touched it. Nothing is taken away from the page below. */
export function FeelsTouch({ children }: { readonly children: ReactNode }) {
  return (
    <View
      style={{ flex: 1 }}
      onStartShouldSetResponderCapture={() => {
        touched();
        return false;
      }}
    >
      {children}
    </View>
  );
}

/** Stands once in the app, above every page: it asks whether anything is new, as long as somebody works here. */
export function WorkHost() {
  const { shop } = useWhether();
  const beside = useOpensBeside(false);
  const tablet = useTablet();
  useTabletState(shop && tablet ? shop : null);
  useEffect(() => {
    if (!shop) {
      beat.reset();
      return;
    }
    const end = keepAsking(shop);
    return () => {
      end();
      closeEverything();
    };
  }, [shop]);
  if (!shop) return null;
  return (
    <ShopIsHere shop={shop} waits={null}>
      <OpensItself value={beside}>
        <StaysOn />
        {tablet?.kind === "tablet" && !tablet.acts ? <StandsAtItsPlace /> : null}
        <AboveThePages />
      </OpensItself>
    </ShopIsHere>
  );
}

/** What was tapped without a signal goes out by itself with the first question that gets through. */
function useSendsWhatWaited(): void {
  const { at, trouble } = beat.useNow();
  useEffect(() => {
    if (at === 0 || trouble !== null) return;
    void sendWaiting();
    void sendLeft();
    void sendReceipts();
  }, [at, trouble]);
}

const HALF_AN_HOUR = 30 * 60_000;
const LOW = 20;
const TEN_MINUTES = 10 * 60_000;
/**
 * A tablet of the shop stays on while it is on its cable, while the shop is open, and while somebody works behind a closed door. On a phone a
 * few pages do, because both hands are busy there. After two minutes without a touch both turn dark.
 */
function StaysOn() {
  const { pulse } = beat.useNow();
  const { shop, work } = useShop();
  useRemembersWhere(shop, work.name);
  useSendsWhatWaited();
  useSendsOnLeaving();
  usePrintsSold(shop);
  const tablet = useTablet();
  const how = useHowItIs();
  const page = usePageStaysOn();
  // Time goes by without anybody drawing this again.
  useNow(30_000);
  const isShops = tablet?.kind === "tablet";
  const isInUse = untouchedFor() < HALF_AN_HOUR;
  const isOn = isShops
    ? tablet.staysOn && ((how?.isCharging ?? false) || (pulse?.isOpen ?? false) || isInUse)
    : page.isOn && isInUse && ((how?.isCharging ?? false) || (how?.battery ?? 100) >= LOW);
  useAwake(isOn);
  useTurnsDark(isShops ? tablet.staysOn : page.isOn);
  useTheirTimeEnds(shop);
  useNewVersion(isShops);
  useCable(isShops && how?.isCharging === false);
  return null;
}

/** Ten minutes before closing: a tablet that is not on its cable is off in the morning, and then nobody hears it. */
function useCable(isLoose: boolean): void {
  const { day } = useWork();
  const said = useRef<string | null>(null);
  const closes = day.data?.closing?.at ?? null;
  const left = closes ? Date.parse(closes) - serverNow() : null;
  const isTime = isLoose && left !== null && left > 0 && left < TEN_MINUTES;
  useEffect(() => {
    if (!isTime || said.current === closes) return;
    said.current = closes;
    say("Put this tablet on its cable. Without it nobody hears it in the morning.");
  }, [isTime, closes]);
}

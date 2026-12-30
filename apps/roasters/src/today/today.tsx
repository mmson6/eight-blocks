import { Redirect } from "expo-router";
import { InTab } from "../kit/in-tab";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { SaysNoSignal } from "../shop/no-signal";
import { useShop } from "../shop/shop";
import { DayOnPhone } from "./on-phone";
import { DayOnTablet } from "./on-tablet";

/** The first tab: what to do now, as large as the screen, and what comes after it (roasters 2). */
export function TodayTab() {
  const isPhone = useShape() === "phone";
  // Whoever does the taxes has no work of the day here.
  if (!useShop().worksThere) return <Redirect href={paths.numbers} />;
  return (
    <SaysNoSignal>{isPhone ? <DayOnPhone /> : <InTab tab="index" first={<DayOnTablet />} />}</SaysNoSignal>
  );
}

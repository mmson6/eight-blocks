import { Redirect } from "expo-router";
import { InTab } from "../kit/in-tab";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { DayOnPhone } from "./on-phone";
import { DayOnTablet } from "./on-tablet";

/** The first tab: what to do now, as large as the screen, and what comes after it (roasters 2). */
export function TodayTab() {
  const isPhone = useShape() === "phone";
  // Whoever does the taxes has no work of the day here.
  if (!useShop().worksThere) return <Redirect href={paths.numbers} />;
  return isPhone ? <DayOnPhone /> : <InTab tab="index" first={<DayOnTablet />} />;
}

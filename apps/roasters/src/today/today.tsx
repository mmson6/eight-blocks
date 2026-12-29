import { InTab } from "../kit/in-tab";
import { useShape } from "../kit/shape";
import { DayOnPhone } from "./on-phone";
import { DayOnTablet } from "./on-tablet";

/** The first tab: what to do now, as large as the screen, and what comes after it (roasters 2). */
export function TodayTab() {
  return useShape() === "phone" ? <DayOnPhone /> : <InTab tab="index" first={<DayOnTablet />} />;
}

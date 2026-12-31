import { InTab } from "../kit/in-tab";
import { useShape } from "../kit/shape";
import { SaysNoSignal } from "../shop/no-signal";
import { DayOnPhone } from "./on-phone";
import { DayOnTablet } from "./on-tablet";

/** The first tab: what to do now, as large as the screen, and what comes after it (roasters 2). */
export function TodayTab() {
  const isPhone = useShape() === "phone";
  return (
    <SaysNoSignal>{isPhone ? <DayOnPhone /> : <InTab tab="index" first={<DayOnTablet />} />}</SaysNoSignal>
  );
}

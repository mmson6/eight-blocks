import { requireNativeModule } from "expo";
import { SCHEME } from "../out/opens";
import type { OutsidePhone } from "./outside.types";

/** Our own part in Swift and in Kotlin (modules/shop-tablet). */
const phone = requireNativeModule<{
  setUp(scheme: string): void;
  hasWidget(): Promise<boolean>;
  wakeWidgets(moments: readonly number[]): void;
  setSayings(sayings: string): void;
  sendLater(calls: string): void;
}>("ShopTablet");
phone.setUp(SCHEME);

export const outside: OutsidePhone = {
  hasWidget: () => phone.hasWidget().catch(() => false),
  wakeWidgets: (moments) => phone.wakeWidgets(moments),
  setSayings: (all) => phone.setSayings(JSON.stringify(all)),
  sendLater: (calls) => phone.sendLater(JSON.stringify(calls)),
};

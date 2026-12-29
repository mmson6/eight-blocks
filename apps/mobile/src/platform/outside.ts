import { APP, SITE, USER_AGENT } from "@eightblocks/phone/api/site";
import { requireNativeModule } from "expo";
import { SCHEME } from "../out/opens";
import "../out/pickup-live";
import type { Found, OutsidePhone } from "./outside.types";

/** Our own part in Swift and in Kotlin (modules/lock-screen). It also answers a tap while nothing of this runs. */
const phone = requireNativeModule<{
  setUp(site: string, app: string, userAgent: string, scheme: string): void;
  setPhone(token: string | null): void;
  liveToken(): string | null;
  show(place: string, card: string, opens: string, turns: number | null): Promise<void>;
  keepOnly(places: readonly string[]): Promise<void>;
  find(all: readonly Found[]): void;
  setSayings(sayings: string): void;
  hasWidget(): Promise<boolean>;
  wakeWidgets(moments: readonly number[]): void;
}>("LockScreen");
phone.setUp(SITE, APP, USER_AGENT, SCHEME);

export const outside: OutsidePhone = {
  setPhone: (token) => phone.setPhone(token),
  liveToken: () => phone.liveToken(),
  show: (card) =>
    phone.show(
      card.place,
      JSON.stringify(card),
      `${SITE}${card.opens}`,
      card.turns === null ? null : Date.parse(card.turns),
    ),
  async keepOnly(cards) {
    await phone.keepOnly(cards.map((c) => c.place));
    for (const card of cards) await this.show(card);
  },
  toSearch: (all) => phone.find(all),
  setSayings: (all) => phone.setSayings(JSON.stringify(all)),
  hasWidget: () => phone.hasWidget().catch(() => false),
  wakeWidgets: (moments) => phone.wakeWidgets(moments),
};

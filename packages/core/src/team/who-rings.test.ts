import { describe, expect, it } from "vitest";
import { hearsOnPhoneAtFirst, isNightAt, mayHearOnPhone, type TeamPhone, whoRings } from "./who-rings";

const phone = (id: string, o: Partial<TeamPhone> = {}): TeamPhone => ({
  id,
  role: "staff",
  isOfShop: false,
  wants: true,
  usedToday: false,
  isOffToday: false,
  onVacation: false,
  ...o,
});
const mia = phone("mia", { role: "owner" });
const ana = phone("ana", { role: "manager" });
const jamie = phone("jamie");
const lee = phone("lee");
const ids = (phones: readonly TeamPhone[]) => phones.map((p) => p.id).join(" ");

describe("whose phone rings", () => {
  it("rings where somebody has opened the app today, and everywhere if nobody has yet", () => {
    const shift = { audience: "counter", shift: "today" } as const;
    expect(ids(whoRings([mia, jamie, lee], shift))).toBe("mia jamie lee");
    expect(ids(whoRings([mia, { ...jamie, usedToday: true }, lee], shift))).toBe("jamie");
    expect(ids(whoRings([mia, { ...jamie, usedToday: true }, lee], { ...shift, shift: "everybody" }))).toBe(
      "mia jamie lee",
    );
  });

  it("leaves whoever has a day off or is on vacation alone, except for what nobody should drink", () => {
    const phones = [{ ...mia, onVacation: true }, { ...jamie, usedToday: true, isOffToday: true }, lee];
    expect(ids(whoRings(phones, { audience: "counter", shift: "today" }))).toBe("lee");
    expect(ids(whoRings(phones, { audience: "everybody", always: true }))).toBe("mia jamie lee");
  });

  it("asks the others for the work of the day when owner and manager are away", () => {
    const away = [{ ...mia, onVacation: true }, { ...ana, onVacation: true }, jamie];
    expect(ids(whoRings(away, { audience: "leads", dayWork: true }))).toBe("jamie");
    expect(ids(whoRings(away, { audience: "leads" }))).toBe("");
    expect(
      ids(whoRings([{ ...mia, onVacation: true }, ana, jamie], { audience: "leads", dayWork: true })),
    ).toBe("ana");
  });

  it("counts a phone of the shop as always on the shift, and not as a person", () => {
    const shop = phone("shop", { isOfShop: true });
    const shift = { audience: "counter", shift: "today" } as const;
    expect(ids(whoRings([shop, jamie], shift))).toBe("shop jamie");
    expect(ids(whoRings([shop, { ...jamie, usedToday: true }, lee], shift))).toBe("shop jamie");
    expect(ids(whoRings([shop], { audience: "leads", dayWork: true }))).toBe("shop");
  });

  it("knows who may hear what, and what comes without being asked for", () => {
    expect(mayHearOnPhone("here", "staff")).toBe(true);
    expect(mayHearOnPhone("payout", "staff")).toBe(false);
    expect(mayHearOnPhone("here", "accountant")).toBe(false);
    expect(hearsOnPhoneAtFirst("new_order", "owner")).toBe(false);
    expect(hearsOnPhoneAtFirst("next_roast", "manager")).toBe(true);
  });

  it("is quiet from nine to six", () => {
    expect([1259, 1260, 0, 359, 360].map(isNightAt)).toEqual([false, true, true, true, false]);
  });
});

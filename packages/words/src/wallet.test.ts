import { describe, expect, it } from "vitest";
import { type WalletAbout, walletWords } from "./wallet";

const about: WalletAbout = {
  number: "EB-1042-A",
  shop: "Blue Door Roasters",
  slug: "blue-door",
  street: "2456 N Milwaukee Ave",
  town: "Chicago",
  timeZone: "America/Chicago",
  note: "At the end of the bar",
  name: "Dana K.",
  code: "4711",
  bags: [{ name: "Ethiopia Guji Hambela", size: "12 oz", grind: "whole_bean", quantity: 1 }],
  week: [3, 4, 5].map((weekday) => ({ weekday, opens: 420, closes: 960 })),
  closed: [
    { from: "2027-04-21", until: "2027-04-21" },
    { from: "2027-04-30", until: "2027-04-30" },
  ],
  face: { is: "coming", from: new Date("2027-04-22T15:00:00Z") },
  open: { day: "2027-04-22", windows: [{ opens: 600, closes: 960 }] },
  keptUntil: null,
  today: "2027-04-21",
  web: "https://eightblocks.market",
};
const back = (w: ReturnType<typeof walletWords>, key: string) => w.behind.find((l) => l.key === key)?.says;

describe("the words on a card in a wallet", () => {
  it("say the day and its hours, with the date beside them", () => {
    const w = walletWords(about);
    expect(w).toMatchObject({
      about: "Pick up at Blue Door",
      when: { label: "Pick up", says: "Thu, Apr 22" },
      name: { says: "Dana K." },
      at: { says: "Blue Door Roasters" },
      rows: [{ label: "Thu, Apr 22", says: "10:00 am to 4:00 pm" }],
      scan: {
        holds: "https://eightblocks.market/roaster/blue-door/orders/EB-1042-A?code=4711",
        below: "4711 · Paid",
      },
      opens: "https://eightblocks.market/orders/EB-1042-A",
    });
    expect(back(w, "stand")).toBe("At the end of the bar.");
    // Only what is still true tomorrow.
    expect(back(w, "week")).toBe("Wed to Fri, 7:00 am to 4:00 pm\nClosed Fri, Apr 30");
    expect(JSON.stringify(w)).not.toMatch(/today|tomorrow|now/i);
  });

  it("say until when a ready bag is kept", () => {
    const w = walletWords({
      ...about,
      face: { is: "ready" },
      open: {
        day: "2027-04-23",
        windows: [
          { opens: 420, closes: 720 },
          { opens: 780, closes: 960 },
        ],
      },
      keptUntil: "2027-04-29",
    });
    expect(w.when.says).toBe("Ready");
    expect(w.rows).toEqual([
      { key: "open", label: "Fri, Apr 23", says: "7:00 am to 12:00 pm, 1:00 pm to 4:00 pm" },
      { key: "kept", label: "Kept until", says: "Thu, Apr 29" },
    ]);
    expect(w.near).toBe("Your coffee is ready at Blue Door");
  });

  it("say that nobody has to come anymore, and why", () => {
    const over = (how: "picked_up" | "cancelled" | "by_mail" | "stopped" | "replaced" | "given_up") =>
      walletWords({ ...about, face: { is: "over", how }, open: null });
    expect(over("picked_up").when).toMatchObject({ label: "Picked up" });
    expect(over("stopped").when).toMatchObject({ label: "Stopped", says: "It stays in the shop" });
    expect(over("replaced").when).toMatchObject({ label: "Over", says: "A new bag comes instead" });
    expect(over("cancelled").rows).toEqual([]);
  });

  it("promise no hour when the shop has not said one", () => {
    const w = walletWords({ ...about, face: { is: "coming", from: null }, open: null });
    expect(w.when.says).toBe("New time soon");
    expect(w.rows).toEqual([]);
  });
});

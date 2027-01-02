import {
  bagsLine,
  type ClosedDays,
  clock,
  closedLines,
  closeSentence,
  day,
  dayAt,
  type OpenWindow,
  openingHours,
  shortShop,
} from "./base";

// A pickup as a card in the wallet of a phone (App 5.10). A phone may be without a signal for days, so no word on it is true only today: every
// hour has its date beside it (`packages/core/src/orders/in-wallet.ts`).

type Day = string;
interface Hours {
  readonly opens: number;
  readonly closes: number;
}
export interface WalletAbout {
  readonly number: string;
  readonly shop: string;
  readonly street: string | null;
  readonly town: string | null;
  readonly timeZone: string;
  /** Where to stand in the shop, in its own words. */
  readonly note: string | null;
  /** As the counter reads it. */
  readonly name: string;
  readonly code: string;
  readonly bags: Parameters<typeof bagsLine>[0];
  readonly week: readonly OpenWindow[];
  readonly closed: readonly ClosedDays[];
  readonly face:
    | { readonly is: "coming"; readonly from: Date | null }
    | { readonly is: "ready" }
    | {
        readonly is: "over";
        readonly how: "picked_up" | "cancelled" | "by_mail" | "stopped" | "replaced" | "given_up";
      };
  readonly open: { readonly day: Day; readonly windows: readonly Hours[] } | null;
  readonly keptUntil: Day | null;
  readonly today: Day;
  /** The website. Every link on the card begins with it. */
  readonly web: string;
  readonly slug: string;
}
export interface WalletLineWords {
  readonly key: string;
  readonly label: string;
  readonly says: string;
}
export interface WalletWords {
  /** What a phone reads out. */
  readonly about: string;
  readonly when: WalletLineWords;
  readonly name: WalletLineWords;
  readonly at: WalletLineWords;
  readonly rows: readonly WalletLineWords[];
  readonly behind: readonly WalletLineWords[];
  readonly scan: { readonly holds: string; readonly below: string };
  /** On the lock screen, when the phone is close to the shop. */
  readonly near: string;
  readonly opens: string;
}

const line = (key: string, label: string, says: string): WalletLineWords => ({ key, label, says });
/** "10:00 am to 12:00 pm, 1:00 pm to 5:00 pm" */
const hours = (windows: readonly Hours[]): string =>
  windows.map((h) => `${clock(h.opens)} to ${clock(h.closes)}`).join(", ");
const OVER = {
  picked_up: ["Picked up", "Enjoy it"],
  cancelled: ["Cancelled", "Nothing to pick up"],
  by_mail: ["In the mail", "Nothing to pick up"],
  stopped: ["Stopped", "It stays in the shop"],
  replaced: ["Over", "A new bag comes instead"],
  given_up: ["Over", "Please ask the shop"],
} as const;

export function walletWords(o: WalletAbout): WalletWords {
  const shop = shortShop(o.shop);
  const { face, open } = o;
  const [ended, says] = OVER[face.is === "over" ? face.how : "picked_up"];
  const when =
    face.is === "over"
      ? line("when", ended, says)
      : face.is === "ready"
        ? line("when", "Pick up", "Ready")
        : line("when", "Pick up", face.from ? day(dayAt(face.from, o.timeZone)) : "New time soon");
  const rows =
    face.is === "over"
      ? []
      : [
          ...(open ? [line("open", day(open.day), hours(open.windows))] : []),
          ...(face.is === "ready" && o.keptUntil ? [line("kept", "Kept until", day(o.keptUntil))] : []),
        ];
  const place = [o.street, o.town].filter(Boolean).join(", ");
  const page = `${o.web}/orders/${o.number}`;
  const week = [...openingHours(o.week), ...closedLines(o.closed, o.today).filter((l) => !/today/i.test(l))];
  return {
    about: `Pick up at ${shop}`,
    when,
    name: line("name", "Name", o.name),
    at: line("at", "At", o.shop),
    rows,
    behind: [
      line("inside", "In the bag", bagsLine(o.bags)),
      line("paid", "Paid", "It is paid already. The name is enough at the counter."),
      ...(o.note?.trim() ? [line("stand", "Where to stand", closeSentence(o.note))] : []),
      ...(place ? [line("place", "Address", place)] : []),
      ...(week.length > 0 ? [line("week", "Hours", week.join("\n"))] : []),
      line("order", `Order ${o.number}`, page),
      line("changes", "If something changes", "This card changes by itself. It needs a signal for that."),
    ],
    scan: {
      holds: `${o.web}/roaster/${o.slug}/orders/${o.number}?code=${o.code}`,
      below: `${o.code} · Paid`,
    },
    near: face.is === "ready" ? `Your coffee is ready at ${shop}` : `Your coffee at ${shop}`,
    opens: page,
  };
}

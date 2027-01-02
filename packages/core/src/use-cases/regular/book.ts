import type { EachTime, EveryWeeks, NotSo } from "../../regular/rhythm";
import type { PlainDate } from "../../shared/plain-date";
import type { RegularTerms } from "../tx";

// The same coffee again and again (docs/FLOWS.md, situation 37; Web 12.6 and 12.7). A regular order is a wish with a yes to it.
// Each of its turns becomes a checkout and an order like every other one.

export interface RegularOrder {
  readonly id: string;
  readonly person: { readonly userId: string; readonly email: string };
  readonly shopId: string;
  readonly variantId: string;
  readonly grind: string;
  readonly quantity: number;
  readonly everyWeeks: EveryWeeks;
  readonly get: "pickup" | "shipping";
  readonly addressId: string | null;
  /** What they say at the counter, or what stands on the box. */
  readonly name: string;
  /** The id at the payment company, and what its owner knows of it. */
  readonly card: { readonly id: string; readonly brand: string; readonly last4: string };
  /** A day of the rhythm. */
  readonly anchor: PlainDate;
  /** The price they said yes to. */
  readonly agreed: EachTime;
  /** A higher one that we have said. It counts for the turns after this day of the rhythm, whatever happens to that one until it is charged. */
  readonly next: (EachTime & { readonly after: PlainDate }) | null;
  readonly status: "active" | "paused" | "stopped";
  readonly paused: { readonly because: PausedBecause; readonly until: PlainDate | null } | null;
  readonly startedAt: Date;
}
/** `NotSo`: what they had chosen is not possible anymore, so they choose anew. */
export type PausedBecause = "customer" | "card" | "coffee_gone" | NotSo;
export type StoppedBecause = "customer" | "us" | "shop_left" | "coffee_gone";

export type SkippedBecause =
  | "customer"
  /** No card worked until orders closed. */
  | "card"
  | "sold_out"
  | "no_roast"
  | "roast_full"
  | "shop_away"
  /** We were too late, not they. */
  | "too_late"
  | "paused"
  | "stopped";

export interface Turn {
  readonly id: string;
  /** The day of the rhythm. The roast may be on another one. */
  readonly plannedOn: PlainDate;
  readonly status: "planned" | "set_aside" | "card_failed" | "charged" | "skipped";
  readonly because: SkippedBecause | null;
  readonly roastId: string | null;
  readonly roastOn: PlainDate | null;
  /** Orders for this roast close, and it is charged. */
  readonly chargeAt: Date | null;
  readonly tellAt: Date | null;
  readonly toldAt: Date | null;
  readonly checkoutId: string | null;
  readonly round: number;
}

export interface NewRegular extends Omit<RegularOrder, "id" | "next" | "status" | "paused" | "startedAt"> {
  /** The words on the page when they pressed the button, and the numbers in them. */
  readonly terms: RegularTerms;
  readonly at: Date;
}
export interface RegularChange
  extends Partial<
    Pick<
      RegularOrder,
      | "variantId"
      | "grind"
      | "quantity"
      | "everyWeeks"
      | "get"
      | "addressId"
      | "name"
      | "card"
      | "anchor"
      | "agreed"
      | "next"
    >
  > {
  /** They said yes to something else. What they had said yes to before stays in the record. */
  readonly terms?: RegularTerms & { readonly at: Date };
  readonly status?: "active";
  readonly paused?: { readonly because: PausedBecause; readonly until: PlainDate | null };
  readonly stopped?: { readonly because: StoppedBecause; readonly at: Date };
}
export type TurnChange = Partial<Omit<Turn, "id" | "plannedOn">> & { readonly orderId?: string };

/** What the job has to do now, by regular order. */
export interface RegularsDue {
  /** Its next turn has no roast yet, or the one it had was moved, called off, or takes other days now. */
  readonly plan: readonly string[];
  readonly tell: readonly string[];
  readonly charge: readonly string[];
  /** Orders have closed, and no card worked. */
  readonly over: readonly string[];
  /** A pause that ends in the next days. */
  readonly goOn: readonly string[];
}

export interface Regulars {
  /** Locks it until the transaction ends. Null: there is none, or it is not theirs. */
  get(id: string, userId?: string): Promise<RegularOrder | null>;
  /** The same coffee, ground the same, to the same place, and not stopped. */
  twin(
    r: Pick<RegularOrder, "variantId" | "grind" | "get" | "addressId"> & { readonly userId: string },
    except?: string,
  ): Promise<string | null>;
  /** Null: there is one like it already. */
  begin(r: NewRegular): Promise<string | null>;
  change(id: string, change: RegularChange): Promise<void>;
  /** All of a person that are not stopped. */
  ofPerson(userId: string): Promise<string[]>;
  /** All of a shop that are not stopped. */
  atShop(shopId: string): Promise<string[]>;
  /** One of theirs goes to this address, or is paid with this card. */
  uses(userId: string, what: { readonly address: string } | { readonly card: string }): Promise<boolean>;

  /** The one that waits for its day. */
  openTurn(id: string): Promise<Turn | null>;
  /** The roast of the last turn that was charged. */
  lastRoast(
    id: string,
  ): Promise<{ readonly plannedOn: PlainDate; readonly roastOn: PlainDate | null } | null>;
  /** The number of its order that somebody still waits for. */
  onItsWay(id: string): Promise<string | null>;
  /** From this day of the rhythm on, the first one first. */
  turnsFrom(id: string, day: PlainDate): Promise<Turn[]>;
  /** So many turns in a row, up to the last one, had no card that worked. */
  cardFails(id: string): Promise<number>;
  addTurn(
    regularId: string,
    turn: Omit<Turn, "id" | "round"> & { readonly orderId?: string },
  ): Promise<string>;
  saveTurn(id: string, change: TurnChange): Promise<void>;
  dropTurn(id: string): Promise<void>;
  /** The turn that a checkout was made for. */
  turnOf(checkoutId: string): Promise<{ readonly regularId: string; readonly turnId: string } | null>;
  due(now: Date): Promise<RegularsDue>;
}

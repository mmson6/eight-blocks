import { makeShared } from "@eightblocks/phone/api/shared";
import { noAddress, type TypedAddress } from "../checkout/state";

/**
 * What somebody typed about a gift, between its page and paying it. It names a friend, so it stays in the memory of the app: not in an
 * address, not on the phone. It goes when the gift is paid.
 */
export const gift = makeShared<{
  readonly coffee: { readonly shop: string; readonly slug: string } | null;
  readonly sizeId: string | null;
  readonly quantity: number;
  /** The day of the roast. Null: the next one. */
  readonly on: string | null;
  readonly to: string;
  /** `ask`: we write to the friend. `know`: the giver types the address. */
  readonly how: "ask" | "know";
  readonly email: string;
  readonly grind: string | null;
  readonly address: TypedAddress | null;
  readonly overruled: boolean;
  readonly note: string;
  /** Of somebody without an account. */
  readonly fromName: string;
  readonly fromEmail: string;
}>({
  coffee: null,
  sizeId: null,
  quantity: 1,
  on: null,
  to: "",
  how: "ask",
  email: "",
  grind: null,
  address: null,
  overruled: false,
  note: "",
  fromName: "",
  fromEmail: "",
});
export const LONGEST_NOTE = 200;
export const addressOf = (typed: TypedAddress | null, region: string): TypedAddress =>
  typed ?? noAddress(region);

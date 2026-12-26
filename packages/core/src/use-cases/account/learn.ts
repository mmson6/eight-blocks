import type { Secrets } from "../../ports/secrets";
import type { CheckoutRecord, Tx } from "../tx";
import type { AddressTyped } from "./accounts";

/** The same address, however it was typed: "2718 W. Palmer St" and "2718 w palmer st". */
export const addressKey = (secrets: Pick<Secrets, "fingerprint">, a: AddressTyped): string =>
  secrets.fingerprint(
    [a.street, a.unit ?? "", a.city, a.region, a.postalCode.slice(0, 5)]
      .map((part) => part.toLowerCase().replace(/[^a-z0-9]+/g, ""))
      .join("|"),
  );

/**
 * By which address a customer is known. The door of a friend says nothing about who lives there: when they order themselves, it is
 * their first order. Two gifts to one door know each other, so nobody is new every time.
 */
export const doorOf = (
  secrets: Pick<Secrets, "fingerprint">,
  { address, gift }: { readonly address: AddressTyped | null; readonly gift?: unknown },
): string | null => {
  if (!address) return null;
  const home = addressKey(secrets, address);
  return gift ? secrets.fingerprint(`gift|${home}`) : home;
};

/** What an account learns from a paid bag, so nobody has to type it twice: their name, their roasters, an address. */
export async function learnFrom(
  tx: Tx,
  secrets: Pick<Secrets, "fingerprint">,
  checkout: CheckoutRecord,
  at: Date,
): Promise<void> {
  const { userId } = checkout.person;
  if (!userId) return;
  const person = await tx.accounts.get(userId);
  if (!person) return;
  const { name, address } = checkout.wish;
  if (person.name === "" && name !== "") await tx.accounts.rename(userId, name);
  await tx.accounts.followNew(userId, checkout.id, at);
  if (!address?.keep) return;
  const known = await tx.accounts.addresses(userId);
  if (known.some((k) => addressKey(secrets, k) === addressKey(secrets, address))) return;
  await tx.accounts.saveAddress(userId, {
    ...address,
    id: null,
    checked: address.overruled ? "overruled" : "ok",
    isDefault: known.length === 0,
    at,
  });
}

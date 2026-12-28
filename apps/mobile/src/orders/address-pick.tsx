import type { Order, SavedAddress } from "@eightblocks/contracts";
import { useState } from "react";
import type { ApiError } from "../api/ask";
import { AddressForm } from "../checkout/address-form";
import { addressDoubt } from "../checkout/doubt-sheet";
import {
  asInput,
  checkout,
  inOneLine,
  missingInAddress,
  noAddress,
  type TypedAddress,
} from "../checkout/state";
import { Box } from "../kit/box";
import { useGo } from "../kit/go";
import { Row, Rows } from "../kit/rows";
import { paths } from "../paths";
import { feel } from "../platform/feel";

const ANOTHER = "another";
export const typedFrom = (a: NonNullable<Order["shipTo"]>): TypedAddress => ({
  street: a.street,
  unit: a.unit ?? "",
  city: a.city,
  region: a.region,
  postalCode: a.postalCode,
});

export interface PickedAddress {
  readonly body: ReturnType<typeof asInput> & { readonly overruled: boolean };
}

/** One of the addresses they keep, or a new one, and what the mail says about it. */
export function useAddress(first: {
  readonly saved: readonly SavedAddress[];
  readonly typed: TypedAddress | null;
  readonly name: string;
  readonly region: string;
}) {
  const go = useGo();
  const { saved } = first;
  const [pick, setPick] = useState(first.typed ? ANOTHER : (saved[0]?.id ?? ANOTHER));
  const [name, setName] = useState(first.name);
  const [typed, setTyped] = useState<TypedAddress>(first.typed ?? noAddress(first.region));
  const [wrong, setWrong] = useState<Readonly<Record<string, string>>>({});
  const from = saved.find((s) => s.id === pick);

  /** null: something is missing, and the fields say what. */
  const take = (use: TypedAddress = typed, isOverruled = false): PickedAddress | null => {
    if (from)
      return {
        body: { ...asInput(typedFrom(from), from.recipient), overruled: isOverruled || from.overruled },
      };
    const gaps = {
      ...(name.trim() ? {} : { recipient: "Type the name for the box." }),
      ...missingInAddress(use),
    };
    setWrong(gaps);
    if (Object.keys(gaps).length > 0) return null;
    return { body: { ...asInput(use, name), overruled: isOverruled } };
  };

  /** The mail does not know the address. The sheet asks, and the answer sends it again. */
  const doubt = (error: ApiError, again: (address: PickedAddress) => void): boolean => {
    if (error.code !== "address_unclear") return false;
    const spelled = (error.details.spelled as TypedAddress | undefined) ?? null;
    const now = from ? typedFrom(from) : typed;
    checkout.set({ address: now });
    addressDoubt.set({
      says: String(error.details.says ?? ""),
      spelled,
      answer: (what) => {
        addressDoubt.set({ answer: null });
        checkout.set({ address: null });
        const next = what === "take" && spelled ? { ...spelled, unit: spelled.unit ?? "" } : now;
        setTyped(next);
        again({ body: { ...asInput(next, from?.recipient ?? name), overruled: what === "use" } });
      },
    });
    // It is typed anew, starting from what it was.
    if (from) {
      setTyped(now);
      setName(from.recipient);
      setPick(ANOTHER);
    }
    go(paths.addressDoubt);
    return true;
  };

  const fields = (
    <Box gap={16}>
      <Rows>
        {saved.map((s) => (
          <Row
            key={s.id}
            icon="pin"
            sign="brown"
            title={s.recipient}
            sub={inOneLine(s)}
            on={pick === s.id}
            onPress={() => {
              feel.tick();
              setPick(s.id);
            }}
          />
        ))}
        {saved.length > 0 ? (
          <Row
            icon="plus"
            sign="gray"
            title="Another address"
            on={pick === ANOTHER}
            onPress={() => {
              feel.tick();
              setPick(ANOTHER);
            }}
          />
        ) : null}
      </Rows>
      {from ? null : (
        <AddressForm value={typed} onChange={setTyped} wrong={wrong} recipient={name} onRecipient={setName} />
      )}
    </Box>
  );
  return { take, doubt, fields };
}

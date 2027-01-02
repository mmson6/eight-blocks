import type { SavedAddress } from "@eightblocks/contracts";
import type { ApiError } from "@eightblocks/phone/api/ask";
import { Box } from "@eightblocks/phone/kit/box";
import { useGo } from "@eightblocks/phone/kit/go";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { useWrongs } from "@eightblocks/phone/kit/wrongs";
import { feel } from "@eightblocks/phone/platform/feel";
import { useState } from "react";
import { paths } from "../paths";
import { AddressForm } from "./address-form";
import { doubtAbout } from "./doubt-sheet";
import {
  type AddressTo,
  asInput,
  inOneLine,
  missingInAddress,
  noAddress,
  type TypedAddress,
  typedOf,
} from "./state";

const ANOTHER = "another";
export interface PickedAddress {
  readonly body: AddressTo;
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
  /** The mail does not know what they typed, and they said that it is right. */
  const [isRight, setRight] = useState(false);
  const { wrong, setWrong, clear } = useWrongs();
  const from = saved.find((s) => s.id === pick);

  /** As it stands there now, whatever is missing. */
  const now: PickedAddress = {
    body: from
      ? { ...asInput(typedOf(from), from.recipient), overruled: from.overruled }
      : { ...asInput(typed, name), overruled: isRight },
  };
  /** null: something is missing, and the fields say what. */
  const take = (): PickedAddress | null => {
    const gaps = from
      ? {}
      : {
          ...(name.trim() ? {} : { recipient: "Type the name for the box." }),
          ...missingInAddress(typed),
        };
    setWrong(gaps);
    return Object.keys(gaps).length > 0 ? null : now;
  };

  /** The mail does not know the address. The sheet asks, and the answer sends it again. */
  const doubt = (error: ApiError, again?: (address: PickedAddress) => void): boolean => {
    if (error.code !== "address_unclear") return false;
    const was = from ? typedOf(from) : typed;
    doubtAbout(error, was, {
      answer: (next, isSaidRight) => {
        setTyped(next);
        setRight(isSaidRight);
        again?.({ body: { ...asInput(next, from?.recipient ?? name), overruled: isSaidRight } });
      },
    });
    // It is typed anew, starting from what it was.
    if (from) {
      setTyped(was);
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
        <AddressForm
          value={typed}
          onChange={(next, part) => {
            setTyped(next);
            setRight(false);
            clear(part);
          }}
          wrong={wrong}
          recipient={name}
          onRecipient={(next) => {
            setName(next);
            clear("recipient");
          }}
        />
      )}
    </Box>
  );
  return { now, from, take, doubt, fields };
}

import type { ApiError } from "@eightblocks/phone/api/ask";
import { makeShared } from "@eightblocks/phone/api/shared";
import { Button } from "@eightblocks/phone/kit/button";
import { useGoInstead } from "@eightblocks/phone/kit/go";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { useRouter } from "expo-router";
import { paths } from "../paths";
import { checkout, type TypedAddress } from "./state";

/** What the mail says about an address (Web 2.10), and what somebody does about it. */
interface Doubt {
  readonly says: string;
  /** The address that it is about. It belongs to this question only: a box for a friend must not become the place of the next order. */
  readonly address: TypedAddress | null;
  /** The same address the way the mail writes it. */
  readonly spelled: TypedAddress | null;
  /** The page that asked goes on with this address. `isRight`: they say so, whatever the mail knows. Without it, it is about paying. */
  readonly answer: ((address: TypedAddress, isRight: boolean) => void) | null;
  /** While they pay: which of the addresses that they keep it is. */
  readonly keptId: string | null;
  /** Back to where it was typed, if that is not the page below. */
  readonly typeAnew: (() => void) | null;
}
const NONE: Doubt = { says: "", address: null, spelled: null, answer: null, keptId: null, typeAnew: null };
const doubt = makeShared(NONE);
/** For the sheet that opens next. If the same sheet was closed on another page without an answer, that page must not hear this one. */
export const doubtAbout = (
  error: ApiError,
  address: TypedAddress | null,
  how: Partial<Pick<Doubt, "answer" | "keptId" | "typeAnew">>,
): void => {
  const spelled = error.details.spelled as
    | (Omit<TypedAddress, "unit"> & { unit?: string | null })
    | undefined;
  doubt.set({
    ...NONE,
    says: String(error.details.says ?? "unknown"),
    address,
    spelled: spelled ? { ...spelled, unit: spelled.unit ?? "" } : null,
    ...how,
  });
};

const line = (a: TypedAddress): string =>
  `${a.street}${a.unit ? `, ${a.unit}` : ""}, ${a.city}, ${a.region} ${a.postalCode}`;

/** "Is something missing?" (App 4.27) */
export function DoubtSheet() {
  const router = useRouter();
  const goInstead = useGoInstead();
  const { says, address, spelled, answer, keptId, typeAnew } = doubt.useNow();
  const use = () => {
    if (!answer) checkout.set({ right: address });
    else if (address) answer(address, true);
    router.back();
  };
  const take = () => {
    if (answer && spelled) answer(spelled, false);
    else if (spelled)
      checkout.set(keptId ? { corrected: { id: keptId, address: spelled } } : { address: spelled });
    router.back();
  };
  const change = () => {
    if (typeAnew) return typeAnew();
    if (answer) return router.back();
    // The page for a new one begins with what it was.
    checkout.set({ address });
    goInstead(paths.newAddress);
  };
  const typed = address ? (
    <Rows>
      <Row title={line(address)} sub="What you typed" />
    </Rows>
  ) : null;
  switch (says) {
    case "unit_missing":
      return (
        <Sheet title="Is something missing?">
          <T k="body" tone="soft">
            USPS knows this building, but not the apartment. Without it the box may come back.
          </T>
          {typed}
          <Button onPress={change}>Add the apartment</Button>
          <Button kind="soft" onPress={use}>
            It is a house, use it
          </Button>
        </Sheet>
      );
    case "did_you_mean":
      return (
        <Sheet title="Is this your address?">
          <Rows>{spelled ? <Row title={line(spelled)} sub="How USPS writes it" /> : null}</Rows>
          <Button onPress={take}>Yes, use this one</Button>
          <Button kind="soft" onPress={use}>
            No, keep mine
          </Button>
        </Sheet>
      );
    case "number_unknown":
      return (
        <Sheet title="USPS does not know this number">
          <T k="body" tone="soft">
            Please look at the street and the number once more.
          </T>
          {typed}
          <Button onPress={change}>Change it</Button>
          <Button kind="soft" onPress={use}>
            It is right, use it
          </Button>
        </Sheet>
      );
    default:
      return (
        <Sheet title="USPS does not know this address">
          <T k="body" tone="soft">
            A box sent there may come back, and sending it again costs the postage.
          </T>
          {typed}
          <Button onPress={change}>Change it</Button>
          <Button kind="soft" onPress={use}>
            It is right, use it
          </Button>
        </Sheet>
      );
  }
}

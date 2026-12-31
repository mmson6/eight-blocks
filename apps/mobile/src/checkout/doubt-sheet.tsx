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
export const addressDoubt = makeShared<{
  readonly says: string;
  /** The same address the way the mail writes it. */
  readonly spelled: TypedAddress | null;
  /** The page of the address book. Without it, it is about paying. */
  readonly answer: ((what: "use" | "take") => void) | null;
  /** While they pay: which of the addresses that they keep it is. */
  readonly keptId: string | null;
}>({ says: "", spelled: null, answer: null, keptId: null });

const line = (a: TypedAddress): string =>
  `${a.street}${a.unit ? `, ${a.unit}` : ""}, ${a.city}, ${a.region} ${a.postalCode}`;

/** "Is something missing?" (App 4.27) */
export function DoubtSheet() {
  const router = useRouter();
  const goInstead = useGoInstead();
  const { says, spelled, answer, keptId } = addressDoubt.useNow();
  const { address } = checkout.useNow();
  const use = () => {
    if (answer) answer("use");
    else checkout.set({ overruled: true });
    router.back();
  };
  const take = () => {
    if (answer) answer("take");
    else if (spelled) {
      const next = { ...spelled, unit: spelled.unit ?? "" };
      checkout.set({
        overruled: false,
        ...(keptId ? { address: null, corrected: { id: keptId, address: next } } : { address: next }),
      });
    }
    router.back();
  };
  const change = () => {
    if (answer) router.back();
    else goInstead(paths.newAddress);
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

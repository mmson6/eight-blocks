import { listAddresses } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useGoInstead } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { useRouter } from "expo-router";
import { paths } from "../paths";
import { checkout, inOneLine } from "./state";

/** One of the addresses somebody keeps, or a new one (App 4.13). */
export function ShipToSheet() {
  const router = useRouter();
  const goInstead = useGoInstead();
  const page = useAsk(listAddresses, {});
  const { addressId } = checkout.useNow();
  return (
    <Sheet title="Ship to">
      <Loaded of={page}>
        {({ addresses }) => (
          <Rows>
            {addresses.map((a, i) => (
              <Row
                key={a.id}
                icon="pin"
                sign={i === 0 ? "brown" : "gray"}
                title={a.recipient}
                sub={inOneLine(a)}
                on={addressId ? a.id === addressId : i === 0}
                onPress={() => {
                  // What they said about another address is no answer for this one.
                  checkout.set({ addressId: a.id, overruled: false });
                  router.back();
                }}
              />
            ))}
            <Row icon="plus" sign="gray" title="Add an address" onPress={() => goInstead(paths.newAddress)} />
          </Rows>
        )}
      </Loaded>
    </Sheet>
  );
}

import { listAddresses } from "@eightblocks/contracts";
import { useRouter } from "expo-router";
import { useAsk } from "../api/query";
import { useGoInstead } from "../kit/go";
import { Loaded } from "../kit/loaded";
import { Row, Rows } from "../kit/rows";
import { Sheet } from "../kit/sheet";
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
                  checkout.set({ addressId: a.id });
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

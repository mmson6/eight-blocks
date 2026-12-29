import { ApiError, listAddresses, saveAddress } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGo } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { useWrongs } from "@eightblocks/phone/kit/wrongs";
import { useMe } from "@eightblocks/phone/me/me";
import { askUser } from "@eightblocks/phone/platform/dialog";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useCheckedBag } from "../bag/checked";
import { paths } from "../paths";
import { AddressForm } from "./address-form";
import { addressDoubt } from "./doubt-sheet";
import { asInput, checkout, missingInAddress, noAddress, type TypedAddress } from "./state";

/** Where the box goes (App 4.14, 4.15, 4.27). With an account the address is kept, without one it is only for this order. */
export function NewAddressScreen() {
  const router = useRouter();
  const go = useGo();
  const me = useMe();
  const state = checkout.useNow();
  const bag = useCheckedBag().data;
  const region = bag?.shops[0]?.shop.region ?? "";
  const [typed, setTyped] = useState<TypedAddress | null>(state.address);
  const { wrong, setWrong, clear } = useWrongs();
  const press = usePress();
  const value = typed ?? noAddress(region);

  const keep = (address: TypedAddress, overruled: boolean) =>
    press.run(
      async () => {
        const { id } = await ask(saveAddress, {
          body: { ...asInput(address, state.name ?? me?.name ?? ""), id: null, isDefault: false, overruled },
        });
        await renew(listAddresses);
        checkout.set({ addressId: id, address: null });
        router.back();
      },
      (error) => {
        if (error instanceof ApiError && error.code === "address_unclear") {
          const spelled = (error.details.spelled as TypedAddress | undefined) ?? null;
          checkout.set({ address });
          addressDoubt.set({
            says: String(error.details.says ?? ""),
            spelled,
            answer: (what) => {
              addressDoubt.set({ answer: null });
              const next = what === "take" && spelled ? { ...spelled, unit: spelled.unit ?? "" } : address;
              setTyped(next);
              void keep(next, what === "use");
            },
          });
          go(paths.addressDoubt);
          return " ";
        }
        return null;
      },
    );

  const save = () => {
    const lacks = missingInAddress(value);
    setWrong(lacks);
    if (Object.keys(lacks).length > 0) return;
    const states = [
      ...new Set((bag?.shops ?? []).filter((s) => s.get === "shipping").map((s) => s.shop.region)),
    ];
    const to = value.region.trim().toUpperCase();
    if (states.length > 0 && !states.includes(to))
      return askUser({
        title: `We do not ship to ${w.stateName(to)} yet`,
        text: `Our roasters ship within ${w.list(states.map(w.stateName))}. You can still pick up at any of them.`,
        buttons: [
          { name: "Change address", kind: "cancel" },
          {
            name: "Pick up",
            run: () => {
              router.back();
              const shop = bag?.shops.find((s) => s.get === "shipping");
              if (shop) go(paths.bagHow(shop.shop.id));
            },
          },
        ],
      });
    if (me) return void keep(value, false);
    checkout.set({ address: value, overruled: false });
    router.back();
  };
  return (
    <Page
      title="New address"
      home={paths.checkout}
      footer={
        <Button onPress={save} busy={press.busy}>
          Save
        </Button>
      }
    >
      <AddressForm
        value={value}
        onChange={(next, part) => {
          setTyped(next);
          clear(part);
        }}
        wrong={wrong}
      />
      <Wrong>{press.wrong?.trim()}</Wrong>
    </Page>
  );
}

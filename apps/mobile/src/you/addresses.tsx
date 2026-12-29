import {
  deleteAddress,
  getAccount,
  listAddresses,
  type SavedAddress,
  saveAddress,
} from "@eightblocks/contracts";
import { type ApiError, ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack, useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useWrongs } from "@eightblocks/phone/kit/wrongs";
import { useMe } from "@eightblocks/phone/me/me";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { feel } from "@eightblocks/phone/platform/feel";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { AddressForm } from "../checkout/address-form";
import { addressDoubt } from "../checkout/doubt-sheet";
import {
  asInput,
  checkout,
  inOneLine,
  missingInAddress,
  noAddress,
  type TypedAddress,
  typedOf,
} from "../checkout/state";
import { NeedsAccount } from "../me/needs-account";
import { paths } from "../paths";

/** Where boxes go (App 8.12). The first one is taken when somebody orders. */
export function AddressesScreen() {
  const me = useMe();
  const page = useAsk(listAddresses, {}, { keep: true, when: Boolean(me) });
  if (me === null) return <NeedsAccount title="Addresses" />;
  return (
    <Page
      title="Addresses"
      home={paths.you}
      right={<Round icon="plus" label="Add an address" to={paths.address()} />}
      onRefresh={page.refetch}
    >
      <Loaded of={page}>
        {({ addresses }) =>
          addresses.length === 0 ? (
            <Card p={20} gap={14}>
              <T k="coffee">None yet.</T>
              <T k="body" tone="soft">
                You need one only when something ships to you.
              </T>
              <Button to={paths.address()}>Add an address</Button>
            </Card>
          ) : (
            <Rows inset={58}>
              {addresses.map((a) => (
                <Row
                  key={a.id}
                  icon={a.isDefault ? "house" : "pin"}
                  sign={a.isDefault ? "brown" : "gray"}
                  title={a.recipient}
                  sub={inOneLine(a)}
                  to={paths.address(a.id)}
                />
              ))}
            </Rows>
          )
        }
      </Loaded>
    </Page>
  );
}

/** One of them, or a new one (App 8.13). */
export function AddressScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const me = useMe();
  const page = useAsk(listAddresses, {}, { keep: true, when: Boolean(me) });
  if (me === null) return <NeedsAccount title="Addresses" />;
  if (!page.data)
    return (
      <Page title="Address" home={paths.addresses}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  const { addresses } = page.data;
  return (
    <OneAddress
      key={id ?? "new"}
      address={addresses.find((a) => a.id === id) ?? null}
      name={me?.name ?? ""}
      region={addresses[0]?.region ?? ""}
      isFirst={addresses.length === 0}
    />
  );
}

function OneAddress({
  address: was,
  name: owner,
  region,
  isFirst,
}: {
  readonly address: SavedAddress | null;
  readonly name: string;
  readonly region: string;
  readonly isFirst: boolean;
}) {
  const go = useGo();
  const back = useBack(paths.addresses);
  const { busy, wrong, run } = usePress();
  const [typed, setTyped] = useState<TypedAddress>(was ? typedOf(was) : noAddress(region));
  const [name, setName] = useState(was?.recipient ?? owner);
  const [first, setFirst] = useState(was?.isDefault ?? isFirst);
  const { wrong: gaps, setWrong: setGaps, clear } = useWrongs();

  const doubt = (error: ApiError, address: TypedAddress): string | null => {
    if (error.code !== "address_unclear") return null;
    const spelled = (error.details.spelled as TypedAddress | undefined) ?? null;
    checkout.set({ address });
    addressDoubt.set({
      says: String(error.details.says ?? ""),
      spelled,
      answer: (what) => {
        addressDoubt.set({ answer: null });
        checkout.set({ address: null });
        const next = what === "take" && spelled ? { ...spelled, unit: spelled.unit ?? "" } : address;
        setTyped(next);
        void keep(next, what === "use");
      },
    });
    go(paths.addressDoubt);
    return " ";
  };
  const keep = async (address: TypedAddress, overruled: boolean) => {
    const isDone = await run(
      async () => {
        await ask(saveAddress, {
          body: { ...asInput(address, name), id: was?.id ?? null, isDefault: first, overruled },
        });
        await renew(listAddresses, getAccount);
      },
      (error) => doubt(error, address),
    );
    if (!isDone) return;
    feel.done();
    say("Saved");
    back();
  };
  const save = () => {
    const lacks = {
      ...(name.trim() ? {} : { recipient: "Type the name for the box." }),
      ...missingInAddress(typed),
    };
    setGaps(lacks);
    if (Object.keys(lacks).length > 0) return feel.no();
    const isSame = was !== null && JSON.stringify(typedOf(was)) === JSON.stringify(typed);
    void keep(typed, isSame && was.overruled);
  };
  const remove = () =>
    was &&
    askUser({
      title: "Remove this address?",
      text: inOneLine(was),
      buttons: [
        { name: "Keep it", kind: "cancel" },
        {
          name: "Remove",
          kind: "danger",
          run: () =>
            void run(
              async () => {
                await ask(deleteAddress, { params: { id: was.id } });
                await renew(listAddresses, getAccount);
              },
              (error) =>
                error.details.why === "regular"
                  ? "A regular order goes there. Pick another address there first, then you can remove this one."
                  : null,
            ).then((isDone) => {
              if (!isDone) return;
              say("Removed");
              back();
            }),
        },
      ],
    });
  return (
    <Page
      title={was ? was.recipient : "New address"}
      home={paths.addresses}
      footer={
        <Button onPress={save} busy={busy}>
          Save
        </Button>
      }
    >
      <AddressForm
        value={typed}
        onChange={(next, part) => {
          setTyped(next);
          clear(part);
        }}
        wrong={gaps}
        recipient={name}
        onRecipient={(next) => {
          setName(next);
          clear("recipient");
        }}
      />
      <Rows note={first ? "We fill it in when you order something that ships." : undefined}>
        <Row
          title="Use first"
          control={
            <Switch
              label="Use first"
              on={first}
              // One of them is always the first. It changes when another one gets this place.
              off={isFirst || (was?.isDefault ?? false)}
              onChange={setFirst}
            />
          }
        />
      </Rows>
      {was ? (
        <Rows>
          <Row title="Remove" tone="danger" onPress={remove} />
        </Rows>
      ) : null}
      <Wrong>{wrong?.trim()}</Wrong>
    </Page>
  );
}

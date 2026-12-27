"use client";

import { ApiError, deleteAddress, type SavedAddress, saveAddress } from "@eightblocks/contracts";
import { Button, ButtonLink, Check, Field, Row, Stack } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import {
  AddressFields,
  type AddressFieldsHandle,
  asInput,
  missingInAddress,
  noAddress,
  type TypedAddress,
} from "../checkout/address-fields";
import { AddressNote, type Spelled } from "../checkout/address-note";

/** One address (Web 4.9). The mail is asked, like in the checkout, and can be overruled. */
export function AddressForm({
  address,
  back,
  name,
  region,
  isFirst,
}: {
  readonly address: SavedAddress | null;
  /** Where they came from. */
  readonly back: string;
  readonly name: string;
  /** The state in which a new one begins. */
  readonly region: string;
  /** Nobody has to be asked whether the only address is the one to use. */
  readonly isFirst: boolean;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [recipient, setRecipient] = useState(address?.recipient ?? name);
  const [typed, setTyped] = useState<TypedAddress>(
    address ? { ...address, unit: address.unit ?? "" } : noAddress(region),
  );
  const [isDefault, setDefault] = useState(address?.isDefault ?? false);
  const [missing, setMissing] = useState<Readonly<Record<string, string>>>({});
  const [unclear, setUnclear] = useState<{ says: string; spelled?: Spelled | undefined } | null>(null);
  const fields = useRef<AddressFieldsHandle>(null);
  const done = () => {
    router.push(back);
    router.refresh();
  };
  const save = (use: TypedAddress, overruled = false) => {
    const gaps = missingInAddress(use);
    if (!recipient.trim()) gaps.recipient = "Whose name stands on the box?";
    setMissing(gaps);
    if (Object.keys(gaps).length > 0) return;
    setUnclear(null);
    void run(async () => {
      try {
        await askApi(saveAddress, {
          body: { ...asInput(use, recipient), id: address?.id ?? null, isDefault, overruled },
        });
        done();
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== "address_unclear") throw error;
        const d = error.details as { says?: string; spelled?: Spelled };
        setUnclear({ says: d.says ?? "unknown", spelled: d.spelled });
      }
    });
  };
  return (
    <form
      noValidate
      style={{ maxWidth: 560 }}
      onSubmit={(e) => {
        e.preventDefault();
        save(typed);
      }}
    >
      <Stack gap={18}>
        {unclear ? (
          <AddressNote
            says={unclear.says}
            spelled={unclear.spelled}
            onUse={() => save(typed, true)}
            onTake={(s) => {
              const next = { ...s, unit: s.unit ?? "" };
              setTyped(next);
              save(next);
            }}
            onAddUnit={() => {
              setUnclear(null);
              fields.current?.focus("unit");
            }}
            onChange={() => {
              setUnclear(null);
              fields.current?.focus("street");
            }}
          />
        ) : null}
        <Field
          label="Name"
          autoComplete="name"
          maxLength={100}
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
          wrong={missing.recipient}
        />
        <AddressFields ref={fields} value={typed} wrong={missing} onChange={setTyped} />
        {isFirst ? null : (
          <Check checked={isDefault} onChange={(e) => setDefault(e.target.checked)}>
            Use this address first
          </Check>
        )}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
          {address ? (
            <Button
              look="danger"
              busy={busy}
              onClick={() =>
                void run(
                  async () => {
                    await askApi(deleteAddress, { params: { id: address.id } });
                    done();
                  },
                  (error) =>
                    (error.details as { why?: string }).why === "regular"
                      ? "A regular order goes to this address. Change it there first, then you can delete this one."
                      : null,
                )
              }
            >
              Delete it
            </Button>
          ) : null}
        </Row>
      </Stack>
    </form>
  );
}

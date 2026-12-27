import { listAddresses } from "@eightblocks/contracts";
import { Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AddressForm } from "../../../../src/account/address-form";
import { SitePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { visitor } from "../../../../src/server/visitor";

export const metadata: Metadata = { title: "An address", robots: { index: false } };

/** A new address, or one that is there already (Web 4.9). */
export default async function Page({
  searchParams,
}: {
  readonly searchParams: Promise<{ id?: string; regular?: string }>;
}) {
  const { id, regular } = await searchParams;
  const back =
    regular && /^[0-9a-f-]{36}$/.test(regular) ? paths.regular(regular, "change") : paths.addresses;
  const [{ addresses }, { me, market }] = await Promise.all([
    askForPage(listAddresses, {}, paths.address(id, regular)),
    visitor(),
  ]);
  const address = addresses.find((a) => a.id === id) ?? null;
  if (id && !address) notFound();
  return (
    <SitePage back={back} max={620}>
      <Stack gap={[24, 36]}>
        <ToolTitle>{address ? "Change this address" : "Add an address"}</ToolTitle>
        <AddressForm
          address={address}
          back={back}
          name={me?.name ?? ""}
          region={market.region}
          isFirst={addresses.filter((a) => a.id !== id).length === 0}
        />
      </Stack>
    </SitePage>
  );
}

import { getCosts } from "@eightblocks/contracts";
import { ApiError, sendFile } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { keep, keptValue, useKept } from "@eightblocks/phone/platform/kept-value";
import { randomUUID } from "expo-crypto";
import { keptFiles } from "../platform/kept-files";

// A receipt can be photographed without a signal, and the paper goes into the bin (rule 22). The picture stays on the device until our server has
// it. Then it waits under the costs for a yes, like every other one.

interface Waiting {
  readonly file: string;
  readonly shop: string;
}
const NAME = "receipts";
const waiting = (): readonly Waiting[] => keptValue<readonly Waiting[]>(NAME) ?? [];
const set = (all: readonly Waiting[]): void => void keep(NAME, all.length > 0 ? all : null);

export const useReceiptsLater = (shop: string): number =>
  useKept<readonly Waiting[]>(NAME, [])[0].filter((x) => x.shop === shop).length;

/** false: there was no room for it. */
export async function sendReceiptLater(shop: string, bytes: Uint8Array): Promise<boolean> {
  const file = `receipt-${randomUUID()}.jpg`;
  try {
    await keptFiles.write(file, bytes);
  } catch {
    return false;
  }
  set([...waiting(), { file, shop }]);
  return true;
}

/** Our server can do nothing with it. Whoever is signed out keeps the picture, because the paper is in the bin. */
const isOver = (error: unknown): boolean =>
  error instanceof ApiError &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 401 &&
  error.code !== "too_often";

let sending: Promise<void> | null = null;
/** The oldest first. Called with each pulse that got through (shop/host.tsx). */
export function sendReceipts(): Promise<void> {
  sending ??= send().finally(() => {
    sending = null;
  });
  return sending;
}
async function send(): Promise<void> {
  for (const one of waiting()) {
    const bytes = await keptFiles.read(one.file);
    try {
      if (bytes) await sendFile(`/v1/roaster/${one.shop}/numbers/receipts`, bytes, "image/jpeg");
    } catch (error) {
      if (!isOver(error)) return;
    }
    keptFiles.remove(one.file);
    set(waiting().filter((x) => x.file !== one.file));
    await renew(getCosts);
  }
}

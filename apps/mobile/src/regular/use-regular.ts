import { type ApiError, getRegularOrder, home, listOrders, listRegularOrders } from "@eightblocks/contracts";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { useMe } from "@eightblocks/phone/me/me";

export const useRegulars = () =>
  useAsk(listRegularOrders, {}, { keep: true, when: Boolean(useMe()), fresh: 15 });
export const useRegular = (id: string) =>
  useAsk(getRegularOrder, { params: { id } }, { keep: true, when: id !== "", fresh: 10 });
export const renewRegulars = (): Promise<unknown> =>
  renew(getRegularOrder, listRegularOrders, listOrders, home);

/** Orders for a roast have closed while somebody looked at it. */
export const lateSays = (error: ApiError): string | null =>
  error.code === "too_late" ? "Orders for this roast have closed, so this one is on its way to you." : null;

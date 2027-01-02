import { usePathname } from "expo-router";
import { useOpenIn } from "../kit/beside";
import { useAsleep } from "./touch";

/** Nothing is open that somebody might be busy with: the page Today, the shelf, or a dark screen. */
export function useAtRest(): boolean {
  const path = usePathname();
  const inOrders = useOpenIn("orders").length;
  const inToday = useOpenIn("index").length;
  const isAsleep = useAsleep();
  return isAsleep || (path === "/" && inToday === 0) || (path === "/orders" && inOrders === 0);
}

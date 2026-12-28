import type { Order, OrderBrief } from "@eightblocks/contracts";
import { useGo } from "../kit/go";
import type { MenuItem } from "../kit/menu";
import { paths } from "../paths";

const WAITS = ["placed", "scheduled", "roasted", "ready"];

/** Holding an order (App 5.3), and the three dots on its page. What cannot be done any more says so when it opens. */
export function useOrderMenu() {
  const go = useGo();
  return (o: OrderBrief | Order): readonly MenuItem[] => {
    const isPickup = o.get === "pickup" && WAITS.includes(o.status);
    const mayCancel =
      "allowed" in o ? o.allowed.includes("cancel") : ["placed", "scheduled"].includes(o.status);
    const checkoutId = "payment" in o ? o.payment.checkoutId : null;
    return [
      ...(isPickup && checkoutId && !["ready"].includes(o.status)
        ? [{ name: "Add to calendar", icon: "calendar" as const, run: () => go(paths.calendar(checkoutId)) }]
        : []),
      ...(isPickup
        ? [
            { name: "A friend picks it up", icon: "person" as const, run: () => go(paths.friend(o.number)) },
            { name: "Directions", icon: "pin" as const, run: () => go(paths.directions(o.shop.slug)) },
          ]
        : []),
      { name: "Receipt", icon: "receipt" as const, run: () => go(paths.receipt(o.number)) },
      { name: "Something is wrong", icon: "help" as const, run: () => go(paths.problem(o.number)) },
      ...(WAITS.includes(o.status)
        ? [
            {
              name: "Cancel order",
              icon: "close" as const,
              danger: true,
              apart: true,
              run: () => go(mayCancel ? paths.cancel(o.number) : paths.tooLate(o.number)),
            },
          ]
        : []),
    ];
  };
}

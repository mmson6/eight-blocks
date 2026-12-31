import type { Order, OrderBrief } from "@eightblocks/contracts";
import { useGo } from "@eightblocks/phone/kit/go";
import type { MenuItem } from "@eightblocks/phone/kit/menu";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { noteDate, pickUpDate } from "./pick-up-date";

const coffeesIn = (o: OrderBrief | Order) => ("items" in o ? o.items : o.coffees);
const WAITS = ["placed", "scheduled", "roasted", "ready"];

/** Holding an order (App 5.3), and the three dots on its page. What cannot be done anymore says so when it opens. */
export function useOrderMenu() {
  const go = useGo();
  return (o: OrderBrief | Order): readonly MenuItem[] => {
    const isPickup = o.get === "pickup" && WAITS.includes(o.status) && !("items" in o && w.staysInTheShop(o));
    const mayCancel =
      "allowed" in o ? o.allowed.includes("cancel") : ["placed", "scheduled"].includes(o.status);
    const date = isPickup && o.status !== "ready" ? pickUpDate({ ...o, coffees: coffeesIn(o) }) : null;
    return [
      ...(date
        ? [{ name: "Add to calendar", icon: "calendar" as const, run: () => void noteDate(date) }]
        : []),
      ...(isPickup
        ? [
            { name: "A friend picks it up", icon: "person" as const, run: () => go(paths.friend(o.number)) },
            { name: "Directions", icon: "pin" as const, run: () => go(paths.directions(o.shop.slug)) },
          ]
        : []),
      // Nobody has paid for a test.
      ...(o.isTest
        ? []
        : [{ name: "Receipt", icon: "receipt" as const, run: () => go(paths.receipt(o.number)) }]),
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

import { getCheckout } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useAsk } from "../api/query";
import { Button } from "../kit/button";
import { Loaded } from "../kit/loaded";
import { Row, Rows } from "../kit/rows";
import { Sheet } from "../kit/sheet";
import { noteDate, pickUpDate } from "../orders/pick-up-date";

/** Several roasters, several days: each opens the page of the phone for a new date (App 4.23). A single day opens it right away. */
export function CalendarSheet() {
  const { checkout = "" } = useLocalSearchParams<{ checkout: string }>();
  const page = useAsk(getCheckout, { params: { id: checkout } });
  const [noted, setNoted] = useState<ReadonlySet<string>>(new Set());
  return (
    <Sheet title="Add to my calendar">
      <Loaded of={page}>
        {(c) => (
          <Rows>
            {c.orders.flatMap((o) => {
              const date = o.get === "pickup" ? pickUpDate(o) : null;
              if (!date || !o.pickupFrom) return [];
              const add = async () => {
                if (await noteDate(date)) setNoted((all) => new Set([...all, o.number]));
              };
              const says = noted.has(o.number) ? "Added" : "Add";
              return [
                <Row
                  key={o.number}
                  title={date.title}
                  sub={`${w.dayAndTime(o.pickupFrom, o.shop.timeZone, c.today)}, ${w.shortShop(o.shop.name)}`}
                  hasWords
                  control={
                    <Button
                      small
                      narrow
                      kind="soft"
                      onPress={() => void add()}
                      label={`${says}: ${date.title}`}
                    >
                      {says}
                    </Button>
                  }
                />,
              ];
            })}
          </Rows>
        )}
      </Loaded>
    </Sheet>
  );
}

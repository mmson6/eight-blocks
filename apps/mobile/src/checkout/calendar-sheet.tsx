import { getCheckout } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useAsk } from "../api/query";
import { Box } from "../kit/box";
import { Button } from "../kit/button";
import { Wrong } from "../kit/field";
import { useBack } from "../kit/go";
import { Loaded } from "../kit/loaded";
import { Row, Rows } from "../kit/rows";
import { say } from "../kit/say";
import { Sheet } from "../kit/sheet";
import { type CalendarDate, putIntoCalendar } from "../platform/calendar";
import { feel } from "../platform/feel";
import { shortCoffee } from "../shop/words";

const HOUR = 3_600_000;

/** "New event" (App 4.23): the days on which something can be picked up. */
export function CalendarSheet() {
  const { checkout = "" } = useLocalSearchParams<{ checkout: string }>();
  const back = useBack();
  const page = useAsk(getCheckout, { params: { id: checkout } });
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const add = async (dates: readonly CalendarDate[]) => {
    setBusy(true);
    const how = await putIntoCalendar(dates).catch(() => "failed" as const);
    setBusy(false);
    if (how === "done") {
      feel.done();
      back();
      say(dates.length === 1 ? "In your calendar" : "All in your calendar");
    } else
      setWrong(
        how === "refused"
          ? "Your phone does not let us write into the calendar. You can allow it in its settings."
          : "Your calendar did not take it.",
      );
  };
  return (
    <Sheet title="New event">
      <Loaded of={page}>
        {(c) => {
          const dates = c.orders.flatMap((o) =>
            o.get === "pickup" && o.pickupFrom
              ? [
                  {
                    key: o.number,
                    zone: o.shop.timeZone,
                    today: c.today,
                    title: `Pick up ${shortCoffee(o.coffees[0]?.name ?? "coffee")}`,
                    where: o.shop.name,
                    address: o.shop.address ?? "",
                    from: new Date(o.pickupFrom),
                    until: new Date(new Date(o.pickupFrom).getTime() + HOUR / 2),
                  },
                ]
              : [],
          );
          return (
            <Box gap={16}>
              {dates.map((d) => (
                <Rows key={d.key}>
                  <Row title={d.title} />
                  <Row title={d.where} sub={d.address || undefined} />
                  <Row title="Starts" end={w.dayAndTime(d.from, d.zone)} />
                  <Row title="Remind me" end="1 hour before" />
                </Rows>
              ))}
              <Wrong>{wrong}</Wrong>
              <Button onPress={() => void add(dates)} busy={busy} off={dates.length === 0}>
                Add
              </Button>
            </Box>
          );
        }}
      </Loaded>
    </Sheet>
  );
}

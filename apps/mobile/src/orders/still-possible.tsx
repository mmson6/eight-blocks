import type { Order } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { useGoInstead } from "@eightblocks/phone/kit/go";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { zoneOf } from "./words";

/** What can be done with coffee that is roasted for somebody. */
export function StillPossible({ order: o }: { readonly order: Order }) {
  const goInstead = useGoInstead();
  const isPickup = o.get === "pickup" && !o.gotItAt;
  const closed = o.changeUntil
    ? `Orders closed ${w.dayAndTime(o.changeUntil, zoneOf(o), o.today)}`
    : `${w.shortShop(o.shop.name)} has set it aside for you`;
  return (
    <Box gap={16}>
      <T k="body" tone="soft">
        {`${closed}, and we cannot cancel coffee that ${o.roastedOn ? "was" : "is"} roasted for you.${isPickup ? " You can still change how you get it." : ""}`}
      </T>
      <Rows>
        {isPickup ? (
          <Row
            icon="person"
            sign="gray"
            title="A friend picks it up"
            onPress={() => goInstead(paths.friend(o.number))}
          />
        ) : null}
        {isPickup && o.shipInstead && o.allowed.includes("ship_instead") ? (
          <Row
            icon="truck"
            sign="brown"
            title="Ship it instead"
            end={w.usd(o.shipInstead.cents)}
            onPress={() => goInstead(paths.ship(o.number))}
          />
        ) : null}
        <Row
          icon="help"
          sign="red"
          title="Something is wrong with it"
          onPress={() => goInstead(paths.problem(o.number))}
        />
      </Rows>
    </Box>
  );
}

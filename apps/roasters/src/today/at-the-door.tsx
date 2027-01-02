import type { Waiting } from "@eightblocks/contracts";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import * as w from "@eightblocks/words";
import { Hint } from "../kit/parts";
import { paths } from "../paths";
import type { Stage } from "./matters";
import { lookOf, whatOf } from "./stage";

const bagsOf = (h: Waiting) => h.orders.flatMap((o) => o.coffees).reduce((n, c) => n + c.quantity, 0);

/** Whose bag it is that somebody stands at the door for, and what else they can choose: whoever answers should know both (2.14). */
export function AtTheDoor({ stage }: { readonly stage: Stage }) {
  if (stage.is !== "door") return null;
  const h = stage.who;
  const first = w.firstName(h.name);
  const [order] = h.orders;
  return (
    <>
      {order ? (
        <Rows inset={76}>
          <Row
            strong
            title={`${first}’s ${bagsOf(h) === 1 ? "bag is" : "bags are"} on the shelf`}
            sub={whatOf(h)}
            picture={<Thumb look={lookOf(h)} size={46} />}
            to={paths.order(order.number)}
          />
        </Rows>
      ) : null}
      <Hint>
        {`${first} can also choose another day, the mail for free, or the money. You pay for that, because the hours were yours.`}
      </Hint>
    </>
  );
}

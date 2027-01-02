import type { RoastPlan } from "@eightblocks/contracts";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import * as w from "@eightblocks/words";
import { Tile } from "../kit/parts";
import { paths } from "../paths";

/** Bags of this roast that nobody packs, because it was stopped. They are in no list and in no number, so the page says where they are. */
export function StaysHere({ plan }: { readonly plan: Pick<RoastPlan, "stopped"> }) {
  if (plan.stopped.length === 0) return null;
  return (
    <Rows inset={62}>
      {plan.stopped.map((s) => (
        <Row
          key={s.id}
          strong
          title={`${w.shortCoffee(s.coffee)} is stopped`}
          sub={w.stayHere(s.bags)}
          picture={<Tile icon="warning" shade="red" />}
          to={paths.stopped(s.id)}
        />
      ))}
    </Rows>
  );
}

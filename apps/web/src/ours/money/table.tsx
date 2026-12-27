import type { OurMoneyPage } from "@eightblocks/contracts";
import { Button, Field, Muted, Stack, Table, TextLink } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../../paths";

/** Every entry of the books: how much moved, and whose money it is (Web 10.15). */
export function Entries({ page: p }: { readonly page: OurMoneyPage }) {
  return (
    <Table
      caption="Every movement of money"
      columns={[
        { name: "When", width: "15%" },
        { name: "What, and whose it is", width: "37%" },
        { name: "Order", width: "13%" },
        { name: "Money in", right: true, width: "11%" },
        { name: "Money out", right: true, width: "11%" },
        { name: "Where" },
      ]}
      rows={p.entries.map((entry) => {
        const move = w.moneyMove(entry);
        const when = w.lately(entry.at, p.timeZone, p.today);
        const order = entry.number ? (
          <TextLink key="o" to={paths.admin(`orders/${entry.number.replace(/-[A-Z]+$/, "")}`)}>
            {entry.number}
          </TextLink>
        ) : null;
        return {
          key: entry.id,
          cells: [
            when,
            <Stack key="w">
              <span>{move.what}</span>
              {move.parts ? <Muted size={14}>{move.parts}</Muted> : null}
            </Stack>,
            order,
            move.inCents ? w.usd(move.inCents) : "",
            move.outCents ? w.usd(move.outCents) : "",
            move.where,
          ],
          phone: {
            title: move.what,
            sub: (
              <>
                {when}
                {order ? <>, {order}</> : null}
                <br />
                {move.parts || move.where}
              </>
            ),
            value: move.outCents
              ? `Out ${w.usd(move.outCents)}`
              : move.inCents
                ? `In ${w.usd(move.inCents)}`
                : null,
          },
        };
      })}
    />
  );
}

/** "EB-1042": everything that was booked for one payment. */
export const FindEntries = ({ first }: { readonly first: string }) => (
  <form action={paths.admin("money")} className="row row--wrap row--end" style={{ gap: 10 }}>
    <div className="narrow-tool">
      <Field label="Order number" name="number" defaultValue={first} placeholder="EB-1042" maxLength={20} />
    </div>
    <Button type="submit" look="second" small>
      Find
    </Button>
  </form>
);

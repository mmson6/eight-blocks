import { listRoasters } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Button } from "@eightblocks/phone/kit/button";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Round } from "@eightblocks/phone/kit/round";
import { Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useState } from "react";
import { useArea, useHere } from "../me/visitor";
import { paths } from "../paths";
import { RoasterRow } from "./line";

const STEP = 30;

/** All roasters (App 3.10): who takes orders here first, then everybody we know of. */
export function RoastersScreen() {
  const here = useHere();
  const [area] = useArea();
  const [count, setCount] = useState(STEP);
  const query = { market: here?.market ?? "", ...(here?.near ? { near: here.near } : {}) };
  const when = here !== null;
  const open = useAsk(listRoasters, { query: { ...query, open: "1", count: 60 } }, { when, keep: true });
  const all = useAsk(listRoasters, { query: { ...query, count: Math.min(count, 60) } }, { when, last: true });
  const more = useAsk(
    listRoasters,
    { query: { ...query, from: 60, count: Math.max(1, Math.min(60, count - 60)) } },
    { when: when && count > 60, last: true },
  );
  const refresh = () => Promise.all([open.refetch(), all.refetch()]);
  return (
    <Page
      title="Roasters"
      sub={here?.near && area ? `Nearest to ${area.name} first` : undefined}
      home={paths.shop}
      right={<Round icon="map" label="Map" to={paths.map} />}
      onRefresh={refresh}
    >
      <Loaded of={open}>
        {({ roasters, market, inAll }) => {
          const others = [
            ...(all.data?.roasters ?? []),
            ...(count > 60 ? (more.data?.roasters ?? []) : []),
          ].filter((r) => !r.open && !r.away);
          const away = (all.data?.roasters ?? []).filter((r) => r.away);
          const total = all.data?.total ?? inAll;
          return (
            <>
              <Rows title="Order here" inset={80}>
                {[...roasters, ...away].map((r) => (
                  <RoasterRow key={r.slug} roaster={r} today={market.today} />
                ))}
              </Rows>
              {others.length > 0 ? (
                <Rows title="Not here yet">
                  {others.map((r) => (
                    <RoasterRow key={r.slug} roaster={r} today={market.today} withArea />
                  ))}
                </Rows>
              ) : null}
              {count < Math.min(total, 120) ? (
                <Button
                  kind="soft"
                  onPress={() => setCount(count + STEP)}
                  busy={all.isFetching || more.isFetching}
                >
                  Show more
                </Button>
              ) : total > 120 ? (
                <T k="note" tone="soft" center>
                  The search finds the others by their name.
                </T>
              ) : null}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}

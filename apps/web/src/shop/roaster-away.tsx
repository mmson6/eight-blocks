import type { RoasterPage } from "@eightblocks/contracts";
import { Note, PageTitle, Section, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { RoasterRows } from "./rows";
import { Seller } from "./seller";
import { TellMe } from "./tell-me";
import { whereText } from "./when-text";

/** They take a break. */
export function Away({
  roaster: r,
  email,
}: {
  readonly roaster: RoasterPage;
  readonly email: string | null;
}) {
  const { today, slug: market } = r.market;
  return (
    <Stack gap={[40, 80]}>
      <Stack gap={[14, 20]}>
        <PageTitle>{r.name}</PageTitle>
        <Text tone="muted" size={[16, 18]}>
          {whereText(r.area?.name ?? r.town, r.miles)}
        </Text>
        <div style={{ maxWidth: 640 }}>
          <Note
            live={false}
            title={r.away?.until ? `Back on ${w.longDay(r.away.until)}` : "They take a break"}
          >
            {r.away?.why ? `${w.withDot(w.sentence(r.away.why.trim()))} ` : ""}You can order again when they
            are back. Orders you already placed are not affected.
          </Note>
        </div>
        {r.id ? (
          <div style={{ maxWidth: 640 }}>
            <TellMe
              wish={{ about: "roastery_back", roasteryId: r.id }}
              button="Tell me when they are back"
              email={email}
              to={paths.told(market)}
            />
          </div>
        ) : null}
      </Stack>
      {r.nearby.length > 0 ? (
        <Section title="Order nearby today" more={{ label: "See all", to: paths.coffees(market) }}>
          <RoasterRows roasters={r.nearby} market={market} today={today} />
        </Section>
      ) : null}
      <Seller seller={r.seller} name={r.name} concern={paths.concern(market, r.slug)} />
    </Stack>
  );
}

import type { Home } from "@eightblocks/contracts";
import { RoastTile } from "@eightblocks/phone/kit/coffee";
import { Section, Strip } from "@eightblocks/phone/kit/section";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { byText } from "./words";

/** The next roasts of the shops somebody knows, or of the closest ones. Coffee is about dates. */
export function NextRoasts({ data, sub }: { readonly data: Home; readonly sub?: string | undefined }) {
  if (data.roasts.length === 0) return null;
  return (
    <Section
      title={data.ownRoasts ? "Next roasts" : "Next roasts near you"}
      sub={data.ownRoasts ? undefined : sub}
    >
      <Strip gap={10}>
        {data.roasts.map((r, i) => (
          <RoastTile
            key={r.shop.id}
            weekday={w.weekdayName(r.on)}
            date={w.dayNumber(r.on)}
            shop={w.shortShop(r.shop.name)}
            until={byText(r.orderBy, r.timeZone, data.market.today)}
            look={r.look}
            to={paths.roaster(r.shop.slug)}
            isNext={i === 0}
          />
        ))}
      </Strip>
    </Section>
  );
}

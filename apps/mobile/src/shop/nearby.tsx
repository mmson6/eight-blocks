import { listCoffees } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Section, Strip } from "@eightblocks/phone/kit/section";
import { useHere } from "../me/visitor";
import { paths } from "../paths";
import { OneCoffee } from "./coffee-grid";

/** Where nothing can be ordered, somebody close by has coffee. */
export function NearbyToday({ not }: { readonly not?: string }) {
  const here = useHere();
  const { data } = useAsk(
    listCoffees,
    { query: { market: here?.market ?? "", ...(here?.near ? { near: here.near } : {}), count: 12 } },
    { when: here !== null },
  );
  const coffees = (data?.coffees ?? []).filter((c) => c.shop.slug !== not).slice(0, 8);
  if (!data || coffees.length === 0) return null;
  return (
    <Section title="Order nearby today" all={paths.shop}>
      <Strip>
        {coffees.map((c) => (
          <OneCoffee key={c.id} coffee={c} today={data.market.today} width={166} />
        ))}
      </Strip>
    </Section>
  );
}

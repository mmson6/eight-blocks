import { listCities } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useArea, useHere } from "../me/visitor";
import { paths } from "../paths";

/** All cities, once there is a second one. */
export function CitiesScreen() {
  const router = useRouter();
  const here = useHere();
  const [, setArea] = useArea();
  const page = useAsk(listCities, { query: {} });
  return (
    <Page title="Cities" home={paths.shop}>
      <Loaded of={page}>
        {({ cities }) => (
          <Rows>
            {cities.map((c) => (
              <Row
                key={c.slug}
                title={c.name}
                sub={c.isOpen ? w.count(c.roasters, "roaster") : "Opening soon"}
                off={!c.isOpen}
                on={c.slug === here?.market}
                onPress={() => {
                  feel.tick();
                  setArea({ market: c.slug, slug: "", name: c.name });
                  router.dismissTo(paths.shop);
                }}
              />
            ))}
          </Rows>
        )}
      </Loaded>
    </Page>
  );
}

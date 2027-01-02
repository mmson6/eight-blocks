import { type AnswerOf, listCoffees } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Shape } from "@eightblocks/phone/kit/marks";
import { Page } from "@eightblocks/phone/kit/page";
import { Round } from "@eightblocks/phone/kit/round";
import { Card } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator } from "react-native";
import { BagSign } from "../kit/tops";
import { useHere } from "../me/visitor";
import { paths } from "../paths";
import { CoffeeGrid } from "./coffee-grid";
import { type Filter, Filters } from "./filters";

type Answer = AnswerOf<typeof listCoffees>;
const MANY = 24;

/** All coffees that fit (App 3.3, 3.4, 3.5). More of them come while somebody goes down. */
export function CoffeesScreen() {
  const router = useRouter();
  const said = useLocalSearchParams<{ when?: string; taste?: string; miles?: string; decaf?: string }>();
  const here = useHere();
  const { c } = useLook();
  const filter: Filter = {
    when: said.when === "ready" || said.when === "week" ? said.when : undefined,
    taste: said.taste as Filter["taste"],
    miles: said.miles ? Number(said.miles) : undefined,
    decaf: said.decaf === "1" ? "1" : undefined,
  };
  const page = useInfiniteQuery<
    Answer,
    Error,
    { readonly first: Answer; readonly coffees: Answer["coffees"] },
    readonly unknown[],
    number
  >({
    queryKey: [listCoffees.id, here, filter],
    enabled: here !== null,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      ask(listCoffees, {
        query: { market: here?.market ?? "", near: here?.near, ...filter, from: pageParam, count: MANY },
      }),
    getNextPageParam: (last, all) => {
      const have = all.reduce((n, p) => n + p.coffees.length, 0);
      return last.coffees.length > 0 && have < last.total ? have : undefined;
    },
    select: (d) => ({ first: d.pages[0] as Answer, coffees: d.pages.flatMap((p) => p.coffees) }),
  });
  const total = page.data?.first.total;
  const title =
    filter.when === "ready"
      ? "Ready now"
      : filter.taste
        ? w.taste(filter.taste)
        : filter.decaf
          ? "Decaf"
          : filter.when === "week"
            ? "This week"
            : "All coffees";
  const count = total === undefined ? undefined : w.count(total, "coffee");
  const sub =
    filter.when === "ready"
      ? "Roasted in the last few days"
      : count && filter.when === "week"
        ? `${count}, next roast first`
        : count;
  return (
    <Page
      title={title}
      sub={sub ?? " "}
      home={paths.shop}
      wide
      onRefresh={page.refetch}
      onEnd={() => {
        if (page.hasNextPage && !page.isFetchingNextPage) void page.fetchNextPage();
      }}
      right={
        <>
          <Round icon="map" label="Map" to={paths.map} />
          <BagSign />
        </>
      }
    >
      <Filters
        now={filter}
        onChange={(next) => router.setParams({ when: "", taste: "", miles: "", decaf: "", ...asText(next) })}
      />
      <Loaded of={page} shape={<Grid />}>
        {({ first, coffees }) =>
          coffees.length > 0 ? (
            <>
              <CoffeeGrid coffees={coffees} today={first.market.today} />
              {page.isFetchingNextPage ? (
                <ActivityIndicator color={c.soft} accessibilityLabel="More coffees are on their way" />
              ) : null}
            </>
          ) : (
            <Card gap={12}>
              <T k="heroSmall">Nothing like that right now.</T>
              <T k="body" tone="soft">
                Roasters add new coffees every week. Take a filter away to see the others.
              </T>
              <Button
                kind="soft"
                onPress={() => router.setParams({ when: "", taste: "", miles: "", decaf: "" })}
              >
                Show all coffees
              </Button>
            </Card>
          )
        }
      </Loaded>
    </Page>
  );
}

const asText = (f: Filter): Record<string, string> =>
  Object.fromEntries(Object.entries(f).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])));

const Grid = () => (
  <Box row wrap gap={12}>
    {[1, 2, 3, 4].map((i) => (
      <Shape key={i} h={206} w={166} />
    ))}
  </Box>
);

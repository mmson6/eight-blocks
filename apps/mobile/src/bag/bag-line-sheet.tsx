import { getCoffee } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Choices, Segments } from "@eightblocks/phone/kit/pick";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { useHere } from "../me/visitor";
import { changeBag, changeLine } from "./bag";
import { useCheckedBag } from "./checked";
import { picked } from "./pick";

/** Another size or grind for a coffee that is in the bag already (App 4.5). */
export function BagLineSheet() {
  const at = Number(useLocalSearchParams<{ at: string }>().at);
  const router = useRouter();
  const here = useHere();
  const line = useCheckedBag().data?.lines[at];
  const [sizeId, setSizeId] = useState<string | null>(null);
  const [grind, setGrind] = useState<string | null>(null);
  const page = useAsk(
    getCoffee,
    {
      params: { shop: line?.seller?.slug ?? "", coffee: line?.coffeeSlug ?? "" },
      query: { near: here?.near },
    },
    { when: Boolean(line?.seller && line.coffeeSlug), keep: true },
  );
  return (
    <Sheet title="Change">
      <Loaded of={page}>
        {(c) => {
          const now = picked(c, {
            sizeId: sizeId ?? line?.variantId ?? "",
            grind: grind ?? line?.grind ?? "whole_bean",
            from: line?.from ?? "roast",
          });
          return (
            <>
              <Box row gap={14}>
                <Thumb look={c.look} size={64} />
                <Box flex>
                  <T k="h3">{c.name}</T>
                  <T k="small" tone="soft">
                    {c.shop.name}
                  </T>
                </Box>
              </Box>
              {c.sizes.length > 1 ? (
                <Box gap={8}>
                  <T k="small" tone="soft">
                    Size
                  </T>
                  <Segments
                    label="Size"
                    options={c.sizes.map((s) => ({
                      key: s.variantId,
                      name: `${s.label}, ${w.price(s.priceCents)}`,
                    }))}
                    value={now.size?.variantId ?? ""}
                    onChange={setSizeId}
                  />
                </Box>
              ) : null}
              {(now.size?.grinds.length ?? 0) > 1 ? (
                <Box gap={8}>
                  <T k="small" tone="soft">
                    Grind
                  </T>
                  <Choices
                    label="Grind"
                    options={(now.size?.grinds ?? []).map((g) => ({ key: g, name: w.sentence(w.grind(g)) }))}
                    value={now.grind}
                    onChange={setGrind}
                  />
                </Box>
              ) : null}
              <Button
                onPress={() => {
                  if (now.size)
                    changeBag((b) =>
                      changeLine(b, at, {
                        variantId: now.size?.variantId ?? "",
                        grind: now.grind as "drip",
                        from: now.from,
                        saw: { priceCents: now.size?.priceCents ?? 0, day: now.day },
                      }),
                    );
                  router.back();
                }}
              >
                Save
              </Button>
            </>
          );
        }}
      </Loaded>
    </Sheet>
  );
}

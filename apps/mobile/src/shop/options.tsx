import { getCoffee } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Choices, Segments, Stepper } from "@eightblocks/phone/kit/pick";
import { say } from "@eightblocks/phone/kit/say";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { MOST_OF_ONE } from "../bag/bag";
import { usePick } from "../bag/pick";
import { useHere } from "../me/visitor";

/** Size, grind and how many (App 3.18). */
export function OptionsSheet() {
  const { shop, coffee } = useLocalSearchParams<{ shop: string; coffee: string }>();
  const router = useRouter();
  const here = useHere();
  const page = useAsk(getCoffee, { params: { shop, coffee }, query: { near: here?.near } }, { keep: true });
  const pick = usePick(page.data);
  return (
    <Sheet
      title={page.data?.name}
      footer={
        page.data && page.data.state.is === "for_sale" ? (
          <Button
            onPress={() => {
              pick.putInBag();
              feel.done();
              if (page.data) say({ text: "Added to your bag", look: page.data.look });
              router.back();
            }}
          >
            {`Add to bag, ${w.price(pick.totalCents)}`}
          </Button>
        ) : null
      }
    >
      <Loaded of={page}>
        {(c) => {
          const { today } = c.market;
          const both = pick.size?.ready && pick.size.fromRoast && c.roast;
          return (
            <>
              {c.sizes.length > 1 ? (
                <Choice name="Size">
                  {c.sizes.length <= 3 ? (
                    <Segments
                      label="Size"
                      options={c.sizes.map((s) => ({
                        key: s.variantId,
                        name: `${s.label}, ${w.price(s.priceCents)}`,
                      }))}
                      value={pick.size?.variantId ?? ""}
                      onChange={(sizeId) => pick.change({ sizeId })}
                    />
                  ) : (
                    <Choices
                      label="Size"
                      options={c.sizes.map((s) => ({
                        key: s.variantId,
                        name: `${s.label}, ${w.price(s.priceCents)}`,
                      }))}
                      value={pick.size?.variantId ?? null}
                      onChange={(sizeId) => pick.change({ sizeId })}
                    />
                  )}
                </Choice>
              ) : null}
              {(pick.size?.grinds.length ?? 0) > 1 ? (
                <Choice name="Grind">
                  <Choices
                    label="Grind"
                    options={(pick.size?.grinds ?? []).map((g) => ({ key: g, name: w.sentence(w.grind(g)) }))}
                    value={pick.grind}
                    onChange={(grind) => pick.change({ grind })}
                  />
                </Choice>
              ) : null}
              {both ? (
                <Choice name="Which roast">
                  <Segments
                    label="Which roast"
                    options={[
                      { key: "shelf", name: `Roasted ${w.day(pick.size?.ready ?? "", today)}` },
                      { key: "roast", name: `Roasts ${w.day(c.roast?.on ?? "", today)}` },
                    ]}
                    value={pick.from}
                    onChange={(from) => pick.change({ from })}
                  />
                </Choice>
              ) : null}
              <Box row spread="between" gap={12}>
                <T k="body">How many</T>
                <Stepper
                  value={pick.quantity}
                  most={MOST_OF_ONE}
                  onChange={(quantity) => pick.change({ quantity })}
                  what={c.name}
                />
              </Box>
            </>
          );
        }}
      </Loaded>
    </Sheet>
  );
}

const Choice = ({ name, children }: { readonly name: string; readonly children: React.ReactNode }) => (
  <Box gap={8}>
    <T k="small" tone="soft">
      {name}
    </T>
    {children}
  </Box>
);

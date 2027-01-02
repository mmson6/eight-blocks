import { type CoffeeCard, tasteMatches } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { BagPicture } from "@eightblocks/phone/kit/coffee";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Press } from "@eightblocks/phone/kit/press";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { useHere } from "../me/visitor";
import { paths } from "../paths";
import { stateOf } from "../shop/words";
import { useTasteKept } from "./taste-kept";

const FOR: Readonly<Record<keyof typeof w.BREW_WAYS, string>> = {
  pour_over: "pour-over",
  espresso: "espresso",
  french_press: "French press",
  cold_brew: "cold brew",
};

/** "Three for you" (App 1.11): each from another roaster. */
export function MatchesScreen() {
  const here = useHere();
  const [taste] = useTasteKept();
  const page = useAsk(
    tasteMatches,
    {
      query: {
        market: here?.market ?? "",
        ...(here?.near ? { near: here.near } : {}),
        ...(taste.family ? { family: taste.family } : {}),
      },
    },
    { when: here !== null },
  );
  const says = [
    taste.family ? w.taste(taste.family) : null,
    taste.brew ? `for ${FOR[taste.brew]}` : null,
  ].filter(Boolean);
  return (
    <Page
      title={page.data && page.data.coffees.length < 3 ? "For you" : "Three for you"}
      sub={says.length > 0 ? w.sentence(says.join(", ")) : undefined}
      home={paths.where}
      footer={<Button to={paths.startNotices}>Continue</Button>}
    >
      <Loaded of={page}>
        {({ coffees, market }) =>
          coffees.length === 0 ? (
            <T k="body" tone="soft">
              Nothing of this taste can be ordered today. We look again every morning.
            </T>
          ) : (
            <Box gap={12}>
              {coffees.map((c) => (
                <Match key={c.id} coffee={c} today={market.today} />
              ))}
            </Box>
          )
        }
      </Loaded>
    </Page>
  );
}

/** A coffee as wide as the page, with its bag beside the words. */
export function Match({ coffee: c, today }: { readonly coffee: CoffeeCard; readonly today: string }) {
  const { text } = useLook();
  const field = fieldOf(c.look.color);
  return (
    <On field={field}>
      <Press
        feel="card"
        round={byOs(32, 28)}
        to={paths.coffee(c.shop.slug, c.slug)}
        style={{ minHeight: 166 * Math.min(text, 1.3), backgroundColor: field.field, overflow: "hidden" }}
      >
        <View style={{ position: "absolute", right: 18, top: 14 }}>
          <BagPicture look={c.look} height={210} />
        </View>
        <Box flex spread="between" gap={12} px={20} pt={18} pb={16} style={{ width: "62%" }}>
          <Box gap={3}>
            <T k="card">{c.name}</T>
            <T k="note" tone="soft">
              {w.sentence(c.notes.join(", "))}
            </T>
          </Box>
          <T k="small" w={600}>
            {stateOf(c, today)}
          </T>
        </Box>
      </Press>
    </On>
  );
}

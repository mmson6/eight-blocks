import { Box } from "@eightblocks/phone/kit/box";
import { Page } from "@eightblocks/phone/kit/page";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Press } from "@eightblocks/phone/kit/press";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { BREW_PHOTO } from "../look/photos";
import { paths } from "../paths";
import { type Guide, guideSays } from "./guides";
import { useBrewSettings } from "./settings";
import { type From, useBrewSource } from "./source";
import { inUnits } from "./units";

const WHITE = "#FFFFFF";

/** How to brew it (App 6.9): the recipe of the shop first, then the usual ways. */
export function BrewScreen() {
  const from = useLocalSearchParams() as From;
  const source = useBrewSource(from);
  const { wide } = useLook();
  return (
    <Page
      title="Brew"
      sub={source.name ?? undefined}
      home={from.bag ? paths.shelfBag(from.bag) : paths.shelf}
    >
      <Box gap={12} row={wide} wrap={wide}>
        {source.guides.map((g) => (
          <GuideCard key={g.key} guide={g} from={from} half={wide} />
        ))}
      </Box>
    </Page>
  );
}

function GuideCard({
  guide: g,
  from,
  half,
}: {
  readonly guide: Guide;
  readonly from: From;
  readonly half: boolean;
}) {
  const { text } = useLook();
  const { settings } = useBrewSettings();
  const says = inUnits(guideSays(g), settings);
  return (
    <Press
      feel="card"
      round={byOs(32, 28)}
      to={paths.brewing(g.key, from)}
      style={{
        minHeight: 140 * Math.min(text, 1.4),
        justifyContent: "flex-end",
        overflow: "hidden",
        backgroundColor: "#2A2C2F",
        ...(half ? { width: "48.5%" } : {}),
      }}
    >
      <Photo source={BREW_PHOTO[g.method]} style={{ position: "absolute", inset: 0 }} alt="" />
      <View
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: "linear-gradient(180deg, rgba(14,15,17,0.24) 0%, rgba(14,15,17,0.74) 100%)",
        }}
      />
      <Box px={20} pt={40} pb={16}>
        <T k="h2" color={WHITE}>
          {g.name}
        </T>
        <T k="small" color={WHITE}>
          {says}
        </T>
      </Box>
    </Press>
  );
}

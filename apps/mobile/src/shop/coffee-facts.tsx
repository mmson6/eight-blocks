import type { CoffeePage } from "@eightblocks/contracts";
import { fileAt } from "@eightblocks/phone/api/site";
import { Box } from "@eightblocks/phone/kit/box";
import { Icon } from "@eightblocks/phone/kit/icon";
import { BestBar } from "@eightblocks/phone/kit/marks";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Press } from "@eightblocks/phone/kit/press";
import { T, useField } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { BREW_PHOTO } from "../look/photos";
import { paths } from "../paths";
import { brewSays } from "./brews";
import { fadeAfter, whereText } from "./words";

const days = (from: string, until: string): number =>
  Math.max(0, Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000));

/** What stands below the date (App 3.17): when it is best, where it comes from, how the shop brews it, who sells it. */
export function CoffeeFacts({ coffee: c }: { readonly coffee: CoffeePage }) {
  const field = useField();
  const { large } = useLook();
  const best = c.roast?.best ?? c.ready?.best ?? null;
  const roasted = c.roast?.best ? c.roast.on : c.ready?.roastedOn;
  const brew = c.brews[0];
  const facts: readonly (readonly [string, string | null])[] = [
    ["Taste", c.taste ? w.taste(c.taste) : null],
    ["Roast", c.roastLevel ? w.sentence(c.roastLevel) : null],
    ["From", c.origin],
    ["Grown at", c.grownAt],
    ["Process", c.process],
    ["Variety", c.variety],
    ["Producer", c.producer],
    [
      "In it",
      c.set.length > 0 ? c.set.map((s) => `${s.name}, ${w.weight(s.grams)}`).join("; ") : c.ingredients,
    ],
    ["Allergens", c.allergens],
    ["Organic", c.organic ? "Certified" : null],
  ];
  const line = { height: 0.75, backgroundColor: field?.ink, opacity: 0.18 };
  return (
    <>
      {best && roasted ? (
        <Box gap={14}>
          <T k="h2">{`Best from ${w.longDay(best.from).split(", ")[1]} to ${w.longDay(best.until).split(", ")[1]}`}</T>
          <BestBar
            rest={days(roasted, best.from)}
            best={days(best.from, best.until)}
            fade={fadeAfter(days(best.from, best.until))}
            at={0}
            words
          />
        </Box>
      ) : null}
      {c.description ? <T k="body">{c.description}</T> : null}
      <View>
        {facts
          .filter(([, says]) => says)
          .map(([name, says]) => (
            <View key={name}>
              <View style={line} />
              <Box
                row={!large}
                spread="between"
                gap={large ? 2 : 16}
                py={12}
                at={large ? "start" : "baseline"}
              >
                <T k="row" tone="soft">
                  {name}
                </T>
                <T k="row" w={600} right={!large} style={{ flexShrink: 1 }}>
                  {says}
                </T>
              </Box>
            </View>
          ))}
        <View style={line} />
      </View>
      {brew ? (
        <Press
          feel="card"
          to={paths.brewCoffee(c.shop.slug, c.slug)}
          round={byOs(26, 22)}
          style={{
            minHeight: 150,
            overflow: "hidden",
            backgroundColor: "#8F8B84",
            justifyContent: "flex-end",
          }}
        >
          <Photo source={BREW_PHOTO[brew.method]} style={{ position: "absolute", inset: 0 }} alt="" />
          <View
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: "linear-gradient(to top, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.05) 75%)",
            }}
          />
          <Box p={16} gap={2}>
            <T k="card" color="#FFFFFF">{`How ${w.shortShop(c.shop.name)} brews it`}</T>
            <T k="small" color="#FFFFFF">
              {brewSays(brew)}
            </T>
          </Box>
        </Press>
      ) : null}
      {c.regularly && c.state.is === "for_sale" ? (
        <Press
          feel="card"
          to={paths.startRegular(c.shop.slug, c.slug)}
          style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 60 }}
          testID="regularly"
        >
          <Box w={60} h={60} round={16} at="center" spread="center" bg={`${field?.ink ?? "#000000"}1F`}>
            <Icon name="repeat" size={26} />
          </Box>
          <Box flex>
            <T k="row" w={600}>
              Send it regularly
            </T>
            <T k="small" tone="soft">
              Every week, or every two or four. Skip or stop with one tap.
            </T>
          </Box>
          <Icon name="next" size={20} stroke={2.2} />
        </Press>
      ) : null}
      <Press
        feel="card"
        to={paths.roaster(c.shop.slug)}
        style={{ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 60 }}
      >
        {c.photos[0] ? (
          <Photo
            source={{ uri: fileAt(c.photos[0].url) }}
            style={{ width: 60, height: 60, borderRadius: 16 }}
            alt=""
          />
        ) : null}
        <Box flex>
          <T k="row" w={600}>
            {c.shop.name}
          </T>
          <T k="small" tone="soft">
            {whereText(c.shop.neighborhood, c.shop.miles)}
          </T>
        </Box>
        <Icon name="next" size={20} stroke={2.2} />
      </Press>
      <Box gap={10}>
        <T k="note" tone="soft">
          {`Sold by ${[c.seller.legalName ?? c.shop.name, c.seller.address, c.seller.phone].filter(Boolean).join(", ")}`}
        </T>
        <Press
          to={paths.concern({ shop: c.shop.slug, name: c.shop.name })}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <T k="small" w={600}>
            Report a concern
          </T>
        </Press>
      </Box>
    </>
  );
}

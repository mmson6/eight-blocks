import { Image } from "expo-image";
import { View } from "react-native";
import type { Field } from "../look/colors";
import { useLook } from "../look/look";
import { byOs } from "../look/os";
import { Box } from "./box";
import { OwnBag, type OwnBagName } from "./own-bags";
import { Press } from "./press";
import { On, T } from "./text";

const ROUND = byOs(32, 28);

/** An answer on the color of a taste, with a bag beside it. */
export function BagTile({
  title,
  sub,
  field,
  bag,
  on,
  onPress,
}: {
  readonly title: string;
  readonly sub: string;
  readonly field: Field;
  readonly bag: OwnBagName;
  readonly on?: boolean | undefined;
  readonly onPress: () => void;
}) {
  const { text } = useLook();
  return (
    <On field={field}>
      <Press
        feel="card"
        round={ROUND}
        {...(on === undefined ? {} : { on, role: "radio" as const })}
        onPress={onPress}
        label={`${title}. ${sub}`}
        style={{
          height: 148 * Math.min(text, 1.4),
          backgroundColor: field.field,
          overflow: "hidden",
          justifyContent: "flex-end",
          paddingHorizontal: 20,
          paddingVertical: 18,
        }}
      >
        <View style={{ position: "absolute", right: 10, top: 16, transform: [{ rotate: "8deg" }] }}>
          <OwnBag of={bag} height={190} />
        </View>
        <Box style={{ maxWidth: 210 }}>
          <T k="h2">{title}</T>
          <T k="small" tone="soft">
            {sub}
          </T>
        </Box>
      </Press>
    </On>
  );
}

/** An answer on a photo. */
export function PhotoTile({
  title,
  sub,
  photo,
  on,
  onPress,
  height = 116,
}: {
  readonly title: string;
  readonly sub?: string;
  readonly photo: number;
  readonly on?: boolean | undefined;
  readonly onPress: () => void;
  readonly height?: number;
}) {
  const { text } = useLook();
  return (
    <Press
      feel="card"
      round={ROUND}
      {...(on === undefined ? {} : { on, role: "radio" as const })}
      onPress={onPress}
      label={sub ? `${title}. ${sub}` : title}
      style={{ height: height * Math.min(text, 1.4), overflow: "hidden", backgroundColor: "#4A4A48" }}
    >
      <Image source={photo} style={{ position: "absolute", inset: 0 }} contentFit="cover" alt="" />
      <View
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: "linear-gradient(180deg, rgba(14,15,17,0.22) 0%, rgba(14,15,17,0.72) 100%)",
        }}
      />
      <Box flex spread="end" px={20} py={14}>
        <T k="card" color="#FFFFFF">
          {title}
        </T>
        {sub ? (
          <T k="small" color="#FFFFFF">
            {sub}
          </T>
        ) : null}
      </Box>
    </Press>
  );
}

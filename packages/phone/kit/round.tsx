import type { Href } from "expo-router";
import { View } from "react-native";
import { useLook } from "../look/look";
import { isIphone } from "../look/os";
import { Glass } from "../platform/glass";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { T, useField } from "./text";

const SIZE = isIphone ? 44 : 48;

/** A sign in the bar of a page: glass on an iPhone, only the sign on Android. */
export function Round({
  icon,
  label,
  to,
  onPress,
  count,
  words,
  saves = false,
  dot = false,
  ground = "glass",
  off = false,
  testID,
}: {
  readonly icon?: IconName;
  readonly label: string;
  readonly to?: Href;
  readonly onPress?: () => void;
  /** So many things are in the bag. */
  readonly count?: number;
  /** "Skip" */
  readonly words?: string;
  /** "Done": it is what somebody came here for. */
  readonly saves?: boolean;
  /** Something new is behind it. */
  readonly dot?: boolean;
  /** In a sheet it lies on the sheet and does not float. */
  readonly ground?: "glass" | "fill";
  /** There is nothing behind it now. */
  readonly off?: boolean;
  readonly testID?: string;
}) {
  const { c } = useLook();
  const field = useField();
  const ink = field?.ink ?? c.ink;
  const inside = {
    minWidth: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    paddingHorizontal: count || words ? (isIphone ? 13 : 8) : 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  } as const;
  const content = (
    <>
      {icon ? <Icon name={icon} size={isIphone ? 22 : 24} color={ink} stroke={isIphone ? 2 : 1.8} /> : null}
      {count || words ? (
        <T k="text" w={600} color={saves ? c.link : ink} maxFontSizeMultiplier={1.2}>
          {words ?? count}
        </T>
      ) : null}
      {dot ? (
        <View
          style={{
            position: "absolute",
            top: isIphone ? 9 : 11,
            right: isIphone ? 10 : 12,
            width: 9,
            height: 9,
            borderRadius: 5,
            backgroundColor: c.blue,
            borderWidth: 1.5,
            borderColor: field?.field ?? c.page,
          }}
        />
      ) : null}
    </>
  );
  return (
    <Press
      to={to}
      onPress={onPress}
      label={label}
      off={off}
      round={SIZE / 2}
      style={off ? { opacity: 0.35 } : undefined}
      {...(testID ? { testID } : {})}
    >
      {isIphone && ground === "glass" ? (
        <Glass clear={field !== null} style={inside}>
          {content}
        </Glass>
      ) : (
        <View style={[inside, isIphone ? { backgroundColor: c.fill } : null]}>{content}</View>
      )}
    </Press>
  );
}

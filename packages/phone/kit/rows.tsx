import type { Href } from "expo-router";
import { Children, type ReactNode, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { SIGNS, type Sign } from "../look/colors";
import { OnCard, useLook } from "../look/look";
import { byOs, isIphone } from "../look/os";
import { hasLongWord, STRONG } from "../look/type";
import { Box } from "./box";
import { Icon, type IconName } from "./icon";
import { MENU_WIDTH, type MenuItem, openMenu } from "./menu";
import { Press } from "./press";
import { T, type Tone } from "./text";

export const CARD_ROUND = byOs(26, 22);

/** The small line above a group and below it. */
export function Rows({
  title,
  note,
  inset = 16,
  children,
}: {
  readonly title?: string | undefined;
  readonly note?: string | undefined;
  /** Where the lines between the rows begin: behind the pictures, if there are some. */
  readonly inset?: number;
  readonly children: ReactNode;
}) {
  const { c } = useLook();
  const rows = Children.toArray(children);
  if (rows.length === 0) return null;
  return (
    <View>
      {title ? (
        <Box px={isIphone ? 16 : 4} pb={8}>
          <T k="small" tone="soft" w={STRONG} accessibilityRole="header">
            {title}
          </T>
        </Box>
      ) : null}
      {isIphone ? (
        <Box bg={c.card} round={CARD_ROUND} style={{ overflow: "hidden" }}>
          {rows.map((row, i) => (
            <View key={(row as { key?: string }).key ?? i}>
              {i > 0 ? (
                <View
                  style={{
                    position: "absolute",
                    top: 0,
                    left: inset,
                    right: 16,
                    height: 0.75,
                    backgroundColor: c.line,
                    zIndex: 1,
                  }}
                />
              ) : null}
              <OnCard>{row}</OnCard>
            </View>
          ))}
        </Box>
      ) : (
        <Box gap={2}>
          {rows.map((row, i) => (
            <Box
              key={(row as { key?: string }).key ?? i}
              bg={c.card}
              style={{
                overflow: "hidden",
                borderRadius: 6,
                ...(i === 0 ? { borderTopLeftRadius: CARD_ROUND, borderTopRightRadius: CARD_ROUND } : {}),
                ...(i === rows.length - 1
                  ? { borderBottomLeftRadius: CARD_ROUND, borderBottomRightRadius: CARD_ROUND }
                  : {}),
              }}
            >
              <OnCard>{row}</OnCard>
            </Box>
          ))}
        </Box>
      )}
      {note ? (
        <Box px={isIphone ? 16 : 4} pt={8}>
          <T k="tiny" tone="soft">
            {note}
          </T>
        </Box>
      ) : null}
    </View>
  );
}

export interface RowProps {
  readonly title: string;
  readonly sub?: string | undefined;
  /** A sign at the front, and the color it stands on. */
  readonly icon?: IconName | undefined;
  readonly sign?: Sign;
  /** A small picture at the front. */
  readonly picture?: ReactNode;
  /** At the end: an amount, a choice that is made. */
  readonly end?: string | undefined;
  /** At the end: a switch, a number to change. */
  readonly control?: ReactNode;
  /** That is a button with words on it. In large letters it stands below the others. */
  readonly hasWords?: boolean;
  readonly strong?: boolean;
  readonly tone?: Tone;
  readonly subTone?: Tone;
  readonly to?: Href | undefined;
  readonly onPress?: (() => void) | undefined;
  /** What can be chosen here. It opens as a menu at the line, so not on a sheet: see `Unfold`. A single way is no choice. */
  readonly choices?: readonly MenuItem[] | undefined;
  readonly onHold?: (() => void) | undefined;
  /** One of several, and this is the chosen one. */
  readonly on?: boolean | undefined;
  /** The picture at its front says so already, so it needs no check at its end. */
  readonly unmarked?: boolean;
  /** On a tablet: what it leads to stands open beside this list. */
  readonly shown?: boolean | undefined;
  /** Something to tick off. The tick itself is the picture at the front. */
  readonly ticked?: boolean | undefined;
  /** Leads out of the app. */
  readonly leaves?: boolean;
  readonly off?: boolean;
  readonly busy?: boolean;
  readonly label?: string;
  readonly hint?: string | undefined;
  readonly testID?: string;
}

/** One line of a list. */
export function Row({
  title,
  sub,
  icon,
  sign = "blue",
  picture,
  end,
  control,
  hasWords = false,
  strong = false,
  tone = "ink",
  subTone = "soft",
  to,
  onPress: press,
  choices = [],
  onHold,
  on,
  unmarked = false,
  shown,
  ticked,
  leaves = false,
  off = false,
  busy = false,
  label,
  hint,
  testID,
}: RowProps) {
  const { c, large } = useLook();
  const line = useRef<HostInstance>(null);
  const choose = () =>
    line.current?.measureInWindow((x, y, width, height) =>
      openMenu({ items: choices, at: { x: x + width - MENU_WIDTH, y: y + height + 6 } }),
    );
  const onPress = choices.length > 1 ? choose : press;
  const opens = Boolean(to || onPress);
  // Two things to press never lie in each other: a screen reader would find only the outer one.
  const beside = opens && control ? control : null;
  const isBelow = large && hasWords;
  /** At the end there is room for half a line. An email that does not fit would break in the middle of a word. */
  const isEndBelow = end !== undefined && (large || end.length > 40 || /\S{21}/.test(end));
  /** The picture stands above the words then, and what is at the end beside it. */
  const isStacked = large && Boolean(icon || picture) && hasLongWord(title);
  const signs = (
    <>
      {icon ? (
        isIphone ? (
          <Box at="center" spread="center" w={30} h={30} round={9} bg={SIGNS[sign]}>
            <Icon name={icon} size={19} color="#FFFFFF" />
          </Box>
        ) : (
          <Icon name={icon} size={24} color={tone === "danger" ? c.danger : c.soft} />
        )
      ) : null}
      {picture}
    </>
  );
  const atEnd = (
    <>
      {end && !isEndBelow ? (
        <T k={isIphone ? "row" : "small"} tone="soft" right sums style={{ maxWidth: "50%" }}>
          {end}
        </T>
      ) : null}
      {control && !beside && !isBelow ? <Box>{control}</Box> : null}
      {on && !unmarked ? (
        <Icon name="check" size={20} color={c.link} stroke={2.3} />
      ) : (to || onPress) && on === undefined && ticked === undefined && isIphone && !control ? (
        <Box style={{ marginRight: -4 }}>
          <Icon name={leaves ? "out" : "next"} size={18} color={c.faint} stroke={2.4} />
        </Box>
      ) : leaves ? (
        <Icon name="out" size={20} color={c.soft} />
      ) : null}
    </>
  );
  const inside = (
    <Box
      // Another way to stand is another box: see `share`.
      key={isStacked ? "stacked" : "row"}
      row={!isStacked}
      gap={isStacked ? 10 : isIphone ? 12 : 16}
      px={16}
      style={{
        minHeight: isIphone ? 52 : 60,
        paddingVertical: isIphone ? 11 : 12,
        opacity: off ? 0.45 : 1,
        ...(shown ? { backgroundColor: c.paleBlue } : {}),
      }}
    >
      {isStacked ? (
        <Box row spread="between" gap={12}>
          <Box row gap={12}>
            {signs}
          </Box>
          <Box row gap={12}>
            {atEnd}
          </Box>
        </Box>
      ) : (
        signs
      )}
      <Box flex={!isStacked} gap={isIphone ? 1 : 2}>
        <T k="row" tone={tone} {...(strong ? { w: STRONG } : {})}>
          {title}
        </T>
        {sub ? (
          <T k="rowSub" tone={subTone}>
            {sub}
          </T>
        ) : null}
        {end && isEndBelow ? (
          <T k="rowSub" tone="soft">
            {end}
          </T>
        ) : null}
        {isBelow && !beside ? <Box pt={8}>{control}</Box> : null}
      </Box>
      {isStacked ? null : atEnd}
    </Box>
  );
  if (!opens) return inside;
  const button = (
    <Press
      feel="row"
      to={to}
      onPress={onPress}
      onHold={onHold}
      off={off}
      busy={busy}
      {...(ticked !== undefined
        ? { on: ticked, role: "checkbox" as const }
        : on !== undefined
          ? { on, role: "radio" as const }
          : shown !== undefined
            ? { on: shown, role: "link" as const }
            : {})}
      label={label}
      hint={hint}
      {...(testID ? { testID } : {})}
    >
      {inside}
    </Press>
  );
  if (choices.length > 1)
    return (
      <View ref={line} collapsable={false}>
        {button}
      </View>
    );
  if (!beside) return button;
  return (
    <Box row={!isBelow}>
      <Box flex={!isBelow}>{button}</Box>
      <Box
        {...(isBelow ? { at: "start" as const } : {})}
        style={
          isBelow ? { paddingLeft: picture && !isStacked ? 74 : 16, paddingBottom: 14 } : { paddingRight: 16 }
        }
      >
        {beside}
      </Box>
    </Box>
  );
}

/** Words and an amount, below each other. The last one is the sum. */
export function Sums({
  lines,
}: {
  readonly lines: readonly {
    readonly name: string;
    readonly amount: string;
    readonly tone?: Tone;
    readonly strong?: boolean;
  }[];
}) {
  const { large } = useLook();
  return (
    <View>
      {lines.map(({ name, amount, tone, strong }) => (
        <Box
          key={name}
          py={5}
          // A long name in very large letters has its line, and the amount stands below it.
          {...(large && hasLongWord(name)
            ? { at: "stretch" }
            : { row: true, gap: 16, spread: "between", at: "baseline" })}
        >
          <T
            k={strong ? "row" : "text"}
            tone={tone ?? (strong ? "ink" : "soft")}
            w={strong ? 600 : 400}
            flex={!(large && hasLongWord(name))}
          >
            {name}
          </T>
          <T k={strong ? "row" : "text"} tone={tone ?? "ink"} w={strong ? 600 : 400} right sums>
            {amount}
          </T>
        </Box>
      ))}
    </View>
  );
}

/** A white card on the page. */
export function Card({
  children,
  p = 18,
  gap,
  bg,
}: {
  readonly children: ReactNode;
  readonly p?: number;
  readonly gap?: number;
  readonly bg?: string;
}) {
  const { c } = useLook();
  return (
    <Box bg={bg ?? c.card} round={byOs(28, 22)} p={p} {...(gap === undefined ? {} : { gap })}>
      <OnCard>{children}</OnCard>
    </Box>
  );
}

import type { ReactNode } from "react";
import { Switch as PhoneSwitch, ScrollView, View } from "react-native";
import { PAGE_WIDTH, useLook } from "../look/look";
import { byOs, isBrowser, isIphone } from "../look/os";
import { STRONG } from "../look/type";
import { feel } from "../platform/feel";
import { Box } from "./box";
import { Icon } from "./icon";
import { GUTTER } from "./page";
import { Press } from "./press";
import { T } from "./text";

/** Filters above a list. */
export function Chips({ children }: { readonly children: ReactNode }) {
  const { width, wide } = useLook();
  const side = wide ? Math.max(GUTTER, (width - PAGE_WIDTH) / 2) : GUTTER;
  return (
    <View style={{ marginHorizontal: -side }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingHorizontal: side }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function Chip({
  children,
  on = false,
  opens = false,
  onPress,
}: {
  readonly children: string;
  readonly on?: boolean;
  /** There is more to choose behind it. */
  readonly opens?: boolean;
  readonly onPress: () => void;
}) {
  const { c } = useLook();
  const ink = on ? c.page : c.ink;
  return (
    <Press
      onPress={onPress}
      on={on}
      round={byOs(20, 10)}
      feel="card"
      style={{
        minHeight: 40,
        paddingHorizontal: byOs(16, 14),
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: on ? c.ink : isIphone ? c.card : "transparent",
        ...(isIphone ? {} : { borderWidth: 1, borderColor: on ? c.ink : c.faint }),
      }}
    >
      <T k="chip" color={ink}>
        {children}
      </T>
      {opens ? <Icon name="down" size={15} color={ink} stroke={2.2} /> : null}
    </Press>
  );
}

/** Two or three that exclude each other, all in sight. */
export function Segments<K extends string>({
  options,
  value,
  onChange,
  label,
}: {
  readonly options: readonly { readonly key: K; readonly name: string }[];
  /** Null: none of them yet. */
  readonly value: K | null;
  readonly onChange: (key: K) => void;
  readonly label: string;
}) {
  const { c, dark } = useLook();
  const choose = (key: K) => {
    if (key === value) return;
    feel.tick();
    onChange(key);
  };
  return (
    <Box
      row
      gap={isIphone ? 0 : 2}
      at="stretch"
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={isIphone ? { backgroundColor: c.fill, borderRadius: 20, padding: 2 } : {}}
    >
      {options.map(({ key, name }, i) => {
        const on = key === value;
        const [first, last] = [i === 0, i === options.length - 1];
        return (
          <Press
            key={key}
            role="radio"
            on={on}
            onPress={() => choose(key)}
            style={{
              flex: 1,
              minHeight: byOs(40, 48),
              paddingHorizontal: 8,
              paddingVertical: 6,
              flexDirection: "row",
              gap: 6,
              alignItems: "center",
              justifyContent: "center",
              ...(isIphone
                ? {
                    borderRadius: 18,
                    ...(on
                      ? {
                          backgroundColor: dark ? "#5A5E63" : "#FFFFFF",
                          boxShadow: "0px 2px 8px rgba(0,0,0,0.10)",
                        }
                      : {}),
                  }
                : {
                    backgroundColor: on ? c.blue : c.card,
                    borderTopLeftRadius: on || first ? 24 : 8,
                    borderBottomLeftRadius: on || first ? 24 : 8,
                    borderTopRightRadius: on || last ? 24 : 8,
                    borderBottomRightRadius: on || last ? 24 : 8,
                  }),
            }}
          >
            {on && !isIphone ? <Icon name="check" size={18} color={c.onBlue} stroke={2.3} /> : null}
            <T
              k="small"
              w={on && isIphone ? 600 : 500}
              center
              {...(on && !isIphone ? { color: c.onBlue } : {})}
            >
              {name}
            </T>
          </Press>
        );
      })}
    </Box>
  );
}

/** Several that exclude each other, two in a row. */
export function Choices<K extends string>({
  options,
  value,
  onChange,
  label,
}: {
  readonly options: readonly { readonly key: K; readonly name: string }[];
  readonly value: K | null;
  readonly onChange: (key: K) => void;
  readonly label: string;
}) {
  const { c, large } = useLook();
  return (
    <Box row wrap gap={8} at="stretch" accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(({ key, name }) => {
        const on = key === value;
        const [ground, ink] = on ? [c.ink, c.page] : byOs([c.fill, c.ink], [c.paleBlue, c.onPaleBlue]);
        return (
          <Press
            key={key}
            role="radio"
            on={on}
            round={24}
            feel="card"
            onPress={() => {
              feel.tick();
              onChange(key);
            }}
            style={{
              minHeight: 48,
              paddingHorizontal: 14,
              paddingVertical: 8,
              flexBasis: large ? "100%" : "40%",
              flexGrow: 1,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: ground,
            }}
          >
            <T k="buttonSmall" color={ink} center>
              {name}
            </T>
          </Press>
        );
      })}
    </Box>
  );
}

/** One fewer, one more. */
export function Stepper({
  value,
  least = 1,
  most,
  onChange,
  what,
}: {
  readonly value: number;
  readonly least?: number;
  readonly most: number;
  readonly onChange: (value: number) => void;
  /** Whose number it is, for a screen reader. */
  readonly what: string;
}) {
  const { c } = useLook();
  const step = (by: number, name: "plus" | "minus", label: string) => {
    const next = value + by;
    const off = next < least || next > most;
    return (
      <Press
        quick
        label={`${label}: ${what}`}
        off={off}
        onPress={() => {
          feel.tick();
          onChange(next);
        }}
        style={{
          width: 44,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
          opacity: off ? 0.3 : 1,
        }}
      >
        <Icon name={name} size={18} stroke={2} />
      </Press>
    );
  };
  return (
    <Box row bg={c.fill} round={22} h={44}>
      {step(-1, "minus", "One fewer")}
      <T
        w={600}
        center
        style={{ minWidth: 16 }}
        maxFontSizeMultiplier={1.3}
        accessibilityLabel={`${value}, ${what}`}
      >
        {value}
      </T>
      {step(1, "plus", "One more")}
    </Box>
  );
}

/** The switch of the phone. A browser gets one that looks like it. */
export function Switch({
  on,
  onChange,
  label,
  off = false,
}: {
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
  readonly label: string;
  readonly off?: boolean;
}) {
  const { c, dark } = useLook();
  if (!isBrowser)
    return (
      <PhoneSwitch
        value={on}
        onValueChange={onChange}
        disabled={off}
        accessibilityLabel={label}
        {...(isIphone
          ? {}
          : {
              trackColor: { true: c.blue, false: c.fill },
              thumbColor: on ? c.onBlue : c.soft,
            })}
      />
    );
  return (
    <Press role="switch" on={on} off={off} label={label} onPress={() => onChange(!on)}>
      {isIphone ? (
        <Box row w={62} h={28} round={14} p={2} spread={on ? "end" : "start"} bg={on ? c.green : c.fill}>
          <Box w={38} h={24} round={12} bg="#FFFFFF" style={{ boxShadow: "0px 2px 6px rgba(0,0,0,0.2)" }} />
        </Box>
      ) : (
        <Box
          row
          w={52}
          h={32}
          round={16}
          px={on ? 4 : 8}
          spread={on ? "end" : "start"}
          bg={on ? c.blue : "transparent"}
          style={on ? {} : { borderWidth: 2, borderColor: c.soft, paddingHorizontal: 6 }}
        >
          <Box
            w={on ? 24 : 16}
            h={on ? 24 : 16}
            round={12}
            bg={on ? (dark ? c.onBlue : "#FFFFFF") : c.soft}
          />
        </Box>
      )}
    </Press>
  );
}

/** A choice with a sentence below it: one of a few that need explaining. */
export function BigChoice({
  title,
  sub,
  on,
  onPress,
  end,
}: {
  readonly title: string;
  readonly sub?: string | undefined;
  readonly on: boolean;
  readonly onPress: () => void;
  readonly end?: string;
}) {
  const { c } = useLook();
  return (
    <Press
      role="radio"
      on={on}
      feel="card"
      round={byOs(22, 18)}
      onPress={() => {
        feel.tick();
        onPress();
      }}
      style={{
        padding: 16,
        backgroundColor: c.card,
        borderWidth: 2,
        borderColor: on ? c.blue : "transparent",
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      }}
    >
      <Box flex gap={2}>
        <T k="row" w={STRONG}>
          {title}
        </T>
        {sub ? (
          <T k="small" tone="soft">
            {sub}
          </T>
        ) : null}
      </Box>
      {end ? <T tone="soft">{end}</T> : null}
      {on ? <Icon name="check" size={20} color={c.link} stroke={2.3} /> : null}
    </Press>
  );
}

import { type ReactNode, type Ref, useImperativeHandle, useRef, useState } from "react";
import { TextInput, type TextInputInstance, type TextInputProps, View } from "react-native";
import { useLook } from "../look/look";
import { isBrowser, isIphone } from "../look/os";
import { styleOf } from "../look/type";
import { Box } from "./box";
import { useInSight } from "./in-sight";
import { CARD_ROUND } from "./rows";
import { T } from "./text";

export interface FieldProps
  extends Omit<
    TextInputProps,
    "style" | "value" | "onChange" | "onChangeText" | "defaultValue" | "editable"
  > {
  readonly name: string;
  readonly value: string;
  readonly onChange: (text: string) => void;
  /** Why it cannot be like this. */
  readonly wrong?: string | undefined;
  readonly box?: Ref<TextInputInstance> | undefined;
  /** Several lines: a note, a letter. A number: at least so high. */
  readonly tall?: boolean | number;
  /** On an iPhone its name stands above it. One that is tall has none otherwise, because a title on the page says it. */
  readonly named?: boolean;
  readonly end?: ReactNode;
}

/** One thing to type. On an iPhone it is a row of a card, on Android a box with its name on the edge. */
export function Field({
  name,
  value,
  onChange,
  wrong,
  box,
  tall = false,
  named = false,
  end,
  ...rest
}: FieldProps) {
  const { c, text, large } = useLook();
  const [here, setHere] = useState(false);
  const bring = useInSight();
  const own = useRef<TextInputInstance>(null);
  useImperativeHandle(box, () => own.current as TextInputInstance);
  // A finger on the name means the field. A screen reader hears the name from the field itself, so not a second time.
  const isItsName = {
    "aria-hidden": true,
    onStartShouldSetResponder: () => true,
    onResponderRelease: () => own.current?.focus(),
  };
  /** In large letters there would be room for three of them beside its name. */
  const isBelow = isIphone && (named || (large && !tall));
  const input = (
    <TextInput
      ref={own}
      value={value}
      onChangeText={onChange}
      accessibilityLabel={name}
      multiline={tall !== false}
      placeholderTextColor={c.soft}
      selectionColor={c.blue}
      cursorColor={c.blue}
      onFocus={() => {
        setHere(true);
        bring?.();
      }}
      onBlur={() => setHere(false)}
      {...rest}
      // Its name stands on the edge already.
      placeholder={!isIphone && rest.placeholder === name ? undefined : rest.placeholder}
      style={[
        styleOf(isIphone ? "row" : "text", 400, isBrowser ? text : 1),
        {
          flex: 1,
          minWidth: 0,
          color: c.ink,
          paddingTop: isBelow ? 4 : 14,
          paddingBottom: 14,
          ...(tall
            ? { minHeight: (tall === true ? 110 : tall) * Math.min(text, 1.7), textAlignVertical: "top" }
            : {}),
          // An iPhone cuts off the lower half of large letters that only say what could stand here, when their lines have a height.
          ...(isIphone ? { lineHeight: undefined } : {}),
          ...(isBrowser ? ({ outlineStyle: "none" } as object) : {}),
        },
      ]}
    />
  );
  if (isIphone)
    return (
      <View>
        {isBelow ? (
          <Box px={16} pt={10} {...isItsName}>
            <T k="small" tone={wrong ? "danger" : "soft"}>
              {name}
            </T>
          </Box>
        ) : null}
        <Box row gap={12} px={16} at={tall ? "start" : "center"} style={{ minHeight: 52 }}>
          {tall || isBelow ? null : (
            <View style={{ minWidth: 88, alignSelf: "stretch", justifyContent: "center" }} {...isItsName}>
              <T k="row" tone={wrong ? "danger" : "ink"}>
                {name}
              </T>
            </View>
          )}
          {input}
          {end}
        </Box>
        {wrong ? (
          <Box px={16} pb={12}>
            <Wrong>{wrong}</Wrong>
          </Box>
        ) : null}
      </View>
    );
  const edge = wrong ? c.danger : here ? c.blue : c.faint;
  return (
    <Box gap={6} pt={8}>
      <Box
        row
        gap={8}
        px={16}
        round={14}
        style={{ minHeight: 56, borderWidth: here ? 2 : 1, borderColor: edge, margin: here ? 0 : 1 }}
      >
        <Box px={4} bg={c.page} style={{ position: "absolute", top: -11, left: 12 }} {...isItsName}>
          <T k="tiny" color={wrong ? c.danger : here ? c.link : c.soft}>
            {name}
          </T>
        </Box>
        {input}
        {end}
      </Box>
      {wrong ? <Wrong>{wrong}</Wrong> : null}
    </Box>
  );
}

/** An email. `theirs`: of somebody else, so the phone does not offer the own one. */
export function EmailField({
  name = "Email",
  theirs = false,
  ...rest
}: Omit<FieldProps, "name"> & { readonly name?: string; readonly theirs?: boolean }) {
  return (
    <Field
      name={name}
      inputMode="email"
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={theirs ? "off" : "email"}
      textContentType={theirs ? "none" : "emailAddress"}
      maxLength={200}
      {...rest}
    />
  );
}

/** Fields that belong together. */
export function Fields({
  title,
  note,
  children,
}: {
  readonly title?: string;
  readonly note?: string | undefined;
  readonly children: ReactNode;
}) {
  const { c } = useLook();
  const all = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean) as ReactNode[];
  return (
    <View>
      {title ? (
        <Box px={isIphone ? 16 : 4} pb={8}>
          <T k="small" tone="soft" w={600}>
            {title}
          </T>
        </Box>
      ) : null}
      <Box
        {...(isIphone ? { bg: c.card, round: CARD_ROUND } : { gap: 12 })}
        style={{ overflow: isIphone ? "hidden" : "visible" }}
      >
        {all.map((field, i) => (
          <View key={(field as { key?: string }).key ?? i}>
            {isIphone && i > 0 ? (
              <View style={{ height: 0.75, marginLeft: 16, marginRight: 16, backgroundColor: c.line }} />
            ) : null}
            {field}
          </View>
        ))}
      </Box>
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

/** What went wrong, said at once by a screen reader. */
export function Wrong({ children }: { readonly children: string | null | undefined }) {
  if (!children) return null;
  return (
    <T k="small" tone="danger" accessibilityLiveRegion="polite" role="alert">
      {children}
    </T>
  );
}

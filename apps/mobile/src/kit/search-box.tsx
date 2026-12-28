import type { Ref } from "react";
import { TextInput, type TextInputInstance } from "react-native";
import { useLook } from "../look/look";
import { byOs, isBrowser } from "../look/os";
import { styleOf } from "../look/type";
import { Box } from "./box";
import { Icon } from "./icon";
import { Press } from "./press";

/** Words to look for. */
export function SearchBox({
  value,
  onChange,
  onSubmit,
  says,
  most,
  box,
  autoFocus = false,
  floats = false,
}: {
  readonly value: string;
  readonly onChange: (text: string) => void;
  readonly onSubmit?: () => void;
  readonly says: string;
  /** So many letters. Our server takes no more. */
  readonly most: number;
  readonly box?: Ref<TextInputInstance>;
  readonly autoFocus?: boolean;
  /** It lies over the page, like the signs in the bar. */
  readonly floats?: boolean;
}) {
  const { c, text } = useLook();
  return (
    <Box
      row
      gap={10}
      px={16}
      bg={floats ? c.card : byOs(c.fill, c.card)}
      round={byOs(22, 28)}
      style={{ minHeight: byOs(44, 56), ...(floats ? { boxShadow: `0px 6px 24px ${c.shadow}` } : {}) }}
    >
      <Icon name="search" size={20} color={c.soft} stroke={2} />
      <TextInput
        ref={box}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        placeholder={says}
        placeholderTextColor={c.soft}
        selectionColor={c.blue}
        role="searchbox"
        accessibilityLabel={says}
        returnKeyType="search"
        maxLength={most}
        autoCorrect={false}
        autoFocus={autoFocus}
        style={[
          styleOf("row", 400, isBrowser ? text : 1),
          { flex: 1, minWidth: 0, color: c.ink, paddingVertical: 8 },
          isBrowser ? ({ outlineStyle: "none" } as object) : null,
        ]}
      />
      {value ? (
        <Press
          label="Clear"
          onPress={() => onChange("")}
          style={{ width: 32, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="close" size={18} color={c.soft} stroke={2.2} />
        </Press>
      ) : null}
    </Box>
  );
}

import type { ReactNode } from "react";
import { View } from "react-native";
import { feel } from "../platform/feel";
import { Box } from "./box";
import { Row, type RowProps } from "./rows";

/** One line, and its choice below it. A sheet of an iPhone lets no menu lie above it, so what can be chosen unfolds right here. */
export function Unfold({
  title,
  end,
  sub,
  picture,
  isOpen,
  onPress,
  flush = false,
  children,
}: Pick<RowProps, "title" | "end" | "sub" | "picture"> & {
  readonly isOpen: boolean;
  /** Without it there is only one way. */
  readonly onPress: (() => void) | undefined;
  /** What unfolds has its own edges. */
  readonly flush?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <View>
      <Row
        title={title}
        end={end}
        sub={sub}
        picture={picture}
        onPress={
          onPress
            ? () => {
                feel.tick();
                onPress();
              }
            : undefined
        }
        hint={onPress ? (isOpen ? "Closes the choice" : "Opens the choice") : undefined}
      />
      {isOpen ? (
        <Box px={flush ? 0 : 14} pb={flush ? 0 : 14}>
          {children}
        </Box>
      ) : null}
    </View>
  );
}

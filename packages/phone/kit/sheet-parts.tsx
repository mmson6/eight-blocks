import type { ReactNode } from "react";
import { useLook } from "../look/look";
import { isIphone } from "../look/os";
import { Box } from "./box";
import { Round } from "./round";
import { T } from "./text";

export interface SheetProps {
  readonly title?: string | undefined;
  /** What stands in it. Without `tall` the sheet is as high as this. */
  readonly children: ReactNode;
  /** Nearly the whole screen, and what is in it moves. */
  readonly tall?: boolean;
  /** Stays at the bottom while the rest moves. */
  readonly footer?: ReactNode;
  readonly onClose?: () => void;
  readonly gap?: number;
}

/** Its name and the way out: at the left on an iPhone, at the right on Android. */
export function SheetTop({
  title,
  onClose,
  handle,
}: {
  readonly title?: string | undefined;
  readonly onClose: () => void;
  readonly handle: boolean;
}) {
  const { c } = useLook();
  const close = <Round icon="close" label="Close" onPress={onClose} ground="fill" />;
  return (
    <>
      {handle ? (
        <Box row spread="center" pt={isIphone ? 6 : 14} pb={isIphone ? 4 : 8}>
          <Box w={isIphone ? 36 : 32} h={isIphone ? 5 : 4} round={3} bg={c.faint} />
        </Box>
      ) : null}
      {isIphone ? (
        <Box row gap={10} px={16} pt={6} pb={10} spread="between">
          {close}
          <T k="sheet" center flex accessibilityRole="header">
            {title ?? ""}
          </T>
          <Box w={44} />
        </Box>
      ) : (
        <Box row gap={10} pt={2} pb={10} style={{ paddingLeft: 24, paddingRight: 12 }}>
          <T k="sheet" flex accessibilityRole="header">
            {title ?? ""}
          </T>
          {close}
        </Box>
      )}
    </>
  );
}

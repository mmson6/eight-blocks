import { useRoute } from "expo-router";
import type { ReactNode } from "react";
import { useLook } from "../look/look";
import { isIphone } from "../look/os";
import { Box } from "./box";
import { usePages } from "./pages";
import { Round } from "./round";
import { T } from "./text";
import { useWhose } from "./whose";

export interface SheetProps {
  readonly title?: string | undefined;
  readonly children: ReactNode;
  /** Stays at the bottom while the rest moves. */
  readonly footer?: ReactNode;
  readonly onClose?: () => void;
  readonly gap?: number;
}

/** Whether this sheet is a tall one (src/sheets.ts of the app). */
export function useIsTall(): boolean {
  const { name } = useRoute();
  const { wide } = useLook();
  return usePages().isTall(name, wide);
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
  const whose = useWhose();
  const close = <Round icon="close" label="Close" onPress={onClose} ground="fill" />;
  const name = (
    <Box flex>
      <T k="sheet" center={isIphone} accessibilityRole="header">
        {title ?? ""}
      </T>
      {whose ? (
        <T k="note" tone="soft" center={isIphone} lines={1}>
          {whose}
        </T>
      ) : null}
    </Box>
  );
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
          {name}
          <Box w={44} />
        </Box>
      ) : (
        <Box row gap={10} pt={2} pb={10} style={{ paddingLeft: 24, paddingRight: 12 }}>
          {name}
          {close}
        </Box>
      )}
    </>
  );
}

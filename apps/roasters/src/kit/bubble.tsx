import { Box } from "@eightblocks/phone/kit/box";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";

/** What one of two has said. */
export function Bubble({
  isOurs,
  sub,
  children,
}: {
  /** It comes from the shop, so it stands at the right. */
  readonly isOurs: boolean;
  readonly sub: string;
  readonly children: string;
}) {
  const { c } = useLook();
  return (
    <Box gap={5} style={{ alignSelf: isOurs ? "flex-end" : "flex-start", maxWidth: "84%" }}>
      <Box
        px={15}
        py={11}
        bg={isOurs ? c.paleBlue : c.card}
        style={{
          borderRadius: 22,
          ...(isOurs ? { borderBottomRightRadius: 6 } : { borderBottomLeftRadius: 6 }),
        }}
      >
        <T k="body" color={isOurs ? c.onPaleBlue : c.ink}>
          {children}
        </T>
      </Box>
      <T k="tiny" tone="soft" right={isOurs}>
        {sub}
      </T>
    </Box>
  );
}

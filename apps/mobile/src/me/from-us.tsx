import { Box } from "@eightblocks/phone/kit/box";
import { Icon } from "@eightblocks/phone/kit/icon";
import { CARD_ROUND } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { useStatus } from "@eightblocks/phone/me/me";

const CLOSED = "Closed for a moment: we take no new orders. Your bag stays as it is, and pickups go on.";

/** What everybody has to know right now: a sentence of ours, and that nothing can be ordered for a moment. The website says the same. */
export function FromUs() {
  const { c } = useLook();
  const status = useStatus().data;
  const says = [status?.banner, status?.checkoutClosed ? CLOSED : null].filter((text) => Boolean(text));
  if (says.length === 0) return null;
  return (
    <Box gap={10} accessibilityLiveRegion="polite">
      {says.map((text) => (
        <Box key={text} row at="start" gap={12} p={16} bg={c.paleBlue} round={CARD_ROUND}>
          <Icon name="info" size={22} color={c.onPaleBlue} />
          <T flex color={c.onPaleBlue}>
            {text}
          </T>
        </Box>
      ))}
    </Box>
  );
}

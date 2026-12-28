import { useLook } from "../look/look";
import { Box } from "./box";
import { Icon, type IconName } from "./icon";

/** A sign on a pale square, at the top of a page that asks for something. */
export function BigSign({
  icon,
  tone = "blue",
}: {
  readonly icon: IconName;
  readonly tone?: "blue" | "danger";
}) {
  const { c } = useLook();
  const [ground, ink] = tone === "blue" ? [c.paleBlue, c.onPaleBlue] : [c.paleDanger, c.danger];
  return (
    <Box w={76} h={76} round={22} bg={ground} at="center" spread="center">
      <Icon name={icon} size={36} color={ink} stroke={1.7} />
    </Box>
  );
}

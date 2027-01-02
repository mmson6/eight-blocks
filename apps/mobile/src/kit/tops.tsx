import { Box } from "@eightblocks/phone/kit/box";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { bagsIn, useBag } from "../bag/bag";
import { paths } from "../paths";

/** The signs at the top of the pages that people know from everywhere in the app. */
export function BagSign() {
  const n = bagsIn(useBag());
  return (
    <Round
      icon="bag"
      label={n === 0 ? "Bag, empty" : `Bag, ${n} ${n === 1 ? "item" : "items"}`}
      to={paths.bag}
      count={n}
      testID="bag"
    />
  );
}

/** The first letter of the person, or a head while nobody is signed in. */
export function YouSign() {
  const { c } = useLook();
  const me = useMe();
  const size = byOs(44, 48);
  const inner = byOs(44, 32);
  return (
    <Press
      to={paths.you}
      label={me ? "You" : "You, not signed in"}
      round={size / 2}
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
    >
      <Box w={inner} h={inner} round={inner / 2} bg={c.ink} at="center" spread="center">
        {me ? (
          <T w={600} color={c.page} maxFontSizeMultiplier={1.2}>
            {(me.name || me.email).charAt(0).toUpperCase()}
          </T>
        ) : (
          <Icon name="person" size={22} color={c.page} />
        )}
      </Box>
    </Press>
  );
}

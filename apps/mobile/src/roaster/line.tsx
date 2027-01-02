import type { RoasterLine } from "@eightblocks/contracts";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Row } from "@eightblocks/phone/kit/rows";
import { paths } from "../paths";
import { roasterSays } from "../shop/words";

/** One roaster in a list, with the bag that is roasted next. */
export function RoasterRow({
  roaster: r,
  today,
  withArea = false,
  onPress,
}: {
  readonly roaster: RoasterLine;
  readonly today: string;
  readonly withArea?: boolean;
  readonly onPress?: () => void;
}) {
  return (
    <Row
      strong={r.look !== null}
      picture={r.look ? <Thumb look={r.look} /> : undefined}
      title={r.name}
      sub={roasterSays(r, today, withArea || r.look === null)}
      {...(onPress ? { onPress } : { to: paths.roaster(r.slug) })}
    />
  );
}

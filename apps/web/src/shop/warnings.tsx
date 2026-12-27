import type { RoasterPage } from "@eightblocks/contracts";
import { Inline, Note, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";

/**
 * Nobody should drink a coffee of this roast day. Whoever bought a bag at the counter has no email from us, so for thirty days it stands
 * before everything else on the page of the roastery and on the page of the coffee (docs/PROBLEMS.md, part 4).
 */
export const Warnings = ({
  warnings,
  today,
}: {
  readonly warnings: RoasterPage["warnings"];
  readonly today: string;
}) => (
  <Stack gap={12} as="section">
    {warnings.map((x) => (
      <Note
        key={x.id}
        kind="bad"
        title={`Do not drink ${x.coffee} roasted ${w.day(x.roastedOn, today)}`}
        live={false}
      >
        <span>
          Only bags with this roast date. <Inline to={paths.stopped(x.id)}>What to do if you have one</Inline>
        </span>
      </Note>
    ))}
  </Stack>
);

import { getSwitches } from "@eightblocks/contracts";
import { Panel, SmallTitle, Split, Stack, Text } from "@eightblocks/ui";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { SwitchList } from "../../../src/ours/house/switches";
import { paths } from "../../../src/paths";
import { askOurs, ourMenu } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Switches" };

/** Web 10.22 */
export default async function Page() {
  const [page, { can }] = await Promise.all([askOurs(getSwitches, {}, paths.admin("switches")), ourMenu()]);
  return (
    <OursPage on="Switches" title="Switches" sub="Each one counts at once, and goes in the log.">
      <Split
        width={320}
        gap={[28, 64]}
        side={
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">If payments and the books differ</SmallTitle>
              <Text size={15}>
                Payouts stop by themselves and you get an alarm. Nothing goes out until you look.
              </Text>
            </Stack>
          </Panel>
        }
      >
        <SwitchList page={page} mayAll={can === "everything"} />
      </Split>
    </OursPage>
  );
}

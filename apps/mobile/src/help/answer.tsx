import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { StillComing, TroubleCard } from "@eightblocks/phone/kit/loaded";
import { BestBar } from "@eightblocks/phone/kit/marks";
import { Page } from "@eightblocks/phone/kit/page";
import { Card } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { paths } from "../paths";
import { usePromises } from "./use-promises";

/** One answer (App 8.25). If it did not help, a person does. */
export function AnswerScreen() {
  const { part, n } = useLocalSearchParams<{ part: string; n: string }>();
  const { status, promises } = usePromises();
  const [helped, setHelped] = useState(false);
  if (!promises)
    return (
      <Page title="Help" home={paths.help}>
        <StillComing of={[status]} />
      </Page>
    );
  const answer = w.help(promises)[Number(part)]?.answers[Number(n)];
  if (!answer)
    return (
      <Page home={paths.help}>
        <TroubleCard trouble="gone" again={() => undefined} />
      </Page>
    );
  return (
    <Page title={answer.ask} home={paths.help}>
      {Number(part) === 0 && Number(n) === 0 ? (
        <Card gap={14}>
          <T k="row" w={600}>
            Most coffees
          </T>
          <BestBar rest={7} best={21} fade={21} at={0} words />
          <T k="small" tone="soft">
            Week 1, weeks 2 to 4, and after
          </T>
        </Card>
      ) : null}
      <T k="body">{answer.say}</T>
      {helped ? (
        <T tone="soft">Good to know.</T>
      ) : (
        <Box gap={10}>
          <T k="small" tone="soft">
            Did this help?
          </T>
          <Box row gap={8}>
            <Button small narrow kind="soft" onPress={() => setHelped(true)}>
              Yes
            </Button>
            <Button small narrow kind="soft" to={paths.contact(answer.ask)}>
              No
            </Button>
          </Box>
        </Box>
      )}
    </Page>
  );
}

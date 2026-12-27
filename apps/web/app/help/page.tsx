import { Icon, P, Panel, SmallTitle, Split, Stack, Title, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { SitePage } from "../../src/frames/site";
import { WriteForm } from "../../src/help/write-form";
import { paths } from "../../src/paths";
import { visitor } from "../../src/server/visitor";

export const metadata: Metadata = {
  title: "Help",
  description: "Freshness, pickup, changes and refunds. And a person who answers.",
};

/** Web 11.2 */
export default async function HelpPage() {
  const { me, market } = await visitor();
  return (
    <SitePage>
      <Stack gap={[26, 40]}>
        <ToolTitle>Help</ToolTitle>
        <Split
          width={360}
          gap={[28, 64]}
          side={
            <Panel as="section">
              <Stack gap={12}>
                <SmallTitle as="h2">Write to us</SmallTitle>
                <P size={15}>
                  A person answers within {w.workingHours(market.promises.answerHours)}, 9 to 5, Monday to
                  Friday.
                </P>
                <WriteForm signedIn={me !== null} to={paths.talk} />
              </Stack>
            </Panel>
          }
        >
          <Stack gap={[24, 32]}>
            {w.help(market.promises).map((part, p) => (
              <section key={part.title}>
                <Title style={{ paddingBottom: 8 }}>{part.title}</Title>
                {part.answers.map((a, i) => (
                  <details key={a.ask} className="ask" open={p === 0 && i === 0}>
                    <summary>
                      {a.ask}
                      <span className="ask__more">
                        <Icon name="plus" />
                      </span>
                      <span className="ask__less">
                        <Icon name="minus" />
                      </span>
                    </summary>
                    <P>{a.say}</P>
                  </details>
                ))}
              </section>
            ))}
          </Stack>
        </Split>
      </Stack>
    </SitePage>
  );
}

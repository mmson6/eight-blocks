import { getPhoneAlerts, setPhoneAlerts, type TeamTopic } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import type { IconName } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Tile } from "../kit/parts";
import { registerPhone } from "../out/this-phone";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { StartFrame } from "./frame";
import { useGoOn } from "./go-in";

type Line = { readonly topic: TeamTopic; readonly icon: IconName; readonly sub: string };

/** The five that somebody has an opinion about on the first day. All others stand under "Alerts". `hours`: so long a question waits. */
const first = (hours: number): readonly Line[] => [
  { topic: "here", icon: "people", sub: "They pressed “I am here”" },
  { topic: "question", icon: "clock", sub: `${hours} hours, one tap` },
  { topic: "next_roast", icon: "flame", sub: "When orders close: how many bags and pounds" },
  { topic: "new_order", icon: "orders", sub: "Or once in the evening, with all of them" },
  { topic: "week", icon: "chart", sub: "What you kept, and three things to do" },
];

/** What a phone of the shop says to whoever is on the shift. Nobody chooses there, because it is not theirs. */
const ofTheShift = (hours: number): readonly Line[] => [
  { topic: "here", icon: "people", sub: "They pressed “I am here”" },
  { topic: "sold", icon: "bag", sub: "It has to be set aside" },
  { topic: "question", icon: "clock", sub: `${hours} hours, one tap` },
];

/** What for, before the phone asks whether we may (1.6). A phone asks only once. `of=shop`: it belongs to the shop (1.7). */
export function TellMePage() {
  const { of } = useLocalSearchParams<{ of?: string }>();
  return of === "shop" ? <TellTheShift /> : <TellOne />;
}

function TellTheShift() {
  const { work } = useShop();
  const goOn = useGoOn();
  const { busy, wrong, run } = usePress();
  const allow = () =>
    run(async () => {
      await registerPhone("ask");
      goOn(paths.today);
    });
  return (
    <StartFrame
      words="Welcome."
      title="Should it ring?"
      sub="For whoever is on the shift. At night only what cannot wait."
      gap={12}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} onPress={() => void allow()}>
            Allow notices
          </Button>
          <Button kind="plain" onPress={() => goOn(paths.today)}>
            Not on this phone
          </Button>
        </>
      }
    >
      <Rows inset={62}>
        {ofTheShift(work.promises.shopHours).map(({ topic, icon, sub }) => (
          <Row key={topic} title={w.TEAM_TOPICS[topic].name} sub={sub} picture={<Tile icon={icon} />} />
        ))}
      </Rows>
      <T k="small" tone="soft">
        On silent it only vibrates. That is easy to miss behind a counter.
      </T>
    </StartFrame>
  );
}

function TellOne() {
  const { shop, work } = useShop();
  const goOn = useGoOn();
  const { busy, wrong, run } = usePress();
  const of = useAsk(getPhoneAlerts, { params: { shop } }, { fresh: 60 });
  const [said, setSaid] = useState<Readonly<Partial<Record<TeamTopic, boolean>>>>({});
  const allow = () =>
    run(async () => {
      if (Object.keys(said).length > 0) await ask(setPhoneAlerts, { params: { shop }, body: said });
      await registerPhone("ask");
      goOn(paths.today);
    });
  return (
    <StartFrame
      words="Welcome."
      title="What should reach you here?"
      sub="You can change each one later. At night only what cannot wait."
      gap={12}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} onPress={() => void allow()}>
            Allow notices
          </Button>
          <Button kind="plain" onPress={() => goOn(paths.today)}>
            Only by email
          </Button>
        </>
      }
    >
      <Loaded of={of} needs="Your alerts">
        {(p) => (
          <Rows inset={62}>
            {first(work.promises.shopHours).flatMap(({ topic, icon, sub }) => {
              const now = p.alerts.find((a) => a.topic === topic);
              if (!now) return [];
              return [
                <Row
                  key={topic}
                  title={w.TEAM_TOPICS[topic].name}
                  sub={topic === "here" && p.hasTablet ? w.topicSub("here", true) : sub}
                  picture={<Tile icon={icon} />}
                  control={
                    <Switch
                      label={w.TEAM_TOPICS[topic].name}
                      on={said[topic] ?? now.on}
                      onChange={(on) => setSaid({ ...said, [topic]: on })}
                    />
                  }
                />,
              ];
            })}
          </Rows>
        )}
      </Loaded>
      <T k="small" tone="soft">
        On silent, your phone only vibrates. That is easy to miss behind a counter.
      </T>
    </StartFrame>
  );
}

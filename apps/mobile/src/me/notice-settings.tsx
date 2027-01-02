import { getPhoneTopics, type PhoneTopic, setPhoneTopic } from "@eightblocks/contracts";
import { SAY_IT_DAYS_BEFORE, TELL_BEFORE_EACH } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { know, renew, useAsk } from "@eightblocks/phone/api/query";
import { useAtOnce } from "@eightblocks/phone/api/use-at-once";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded, TroubleCard } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useMe } from "@eightblocks/phone/me/me";
import { useMayNotify } from "@eightblocks/phone/me/phone";
import * as w from "@eightblocks/words";
import { Linking } from "react-native";
import { paths } from "../paths";
import { lookAtLockScreen } from "./lock-screen";
import { registerPhone } from "./this-phone";

interface Line {
  readonly topic: PhoneTopic;
  readonly title: string;
  readonly sub?: string;
}
const GROUPS: readonly { readonly title: string; readonly lines: readonly Line[] }[] = [
  {
    title: "Your orders",
    lines: [
      { topic: "orders", title: "Roasted, ready, delivered", sub: "Always worth knowing" },
      { topic: "lock_screen", title: "On the lock screen", sub: "The day your coffee is ready" },
    ],
  },
  {
    title: "Your shelf",
    lines: [
      { topic: "runs_out", title: "About to run out", sub: `About ${SAY_IT_DAYS_BEFORE} days before` },
      { topic: "at_its_best", title: "At its best from today" },
    ],
  },
  {
    title: "Roasters",
    lines: [
      {
        topic: "roast_days",
        title: "Before each roast",
        sub: `The last morning to order. At most ${w.numberWord(TELL_BEFORE_EACH)} a week from one roaster`,
      },
      { topic: "new_coffee", title: "New coffee" },
      { topic: "offers", title: "Points and offers", sub: "Off until you turn it on" },
    ],
  },
];

/** "9 pm" */
const hourName = (hour: number): string => `${((hour + 11) % 12) + 1} ${hour < 12 ? "am" : "pm"}`;

/** Which notices somebody wants on their phone (App 8.17), and what to do if the phone blocks them all. */
export function NoticeSettingsScreen() {
  const me = useMe();
  const page = useAsk(getPhoneTopics, {}, { keep: true, when: Boolean(me) });
  const [may, look] = useMayNotify();
  const { wrong, save } = useAtOnce();
  const topics = page.data?.topics ?? [];
  const isOn = (topic: PhoneTopic) => topics.find((t) => t.topic === topic)?.on ?? false;
  const change = (topic: PhoneTopic, on: boolean) => {
    const before = page.data;
    if (!before) return;
    know(
      getPhoneTopics,
      {},
      {
        ...before,
        topics: topics.map((t) => (t.topic === topic ? { ...t, on, said: true } : t)),
      },
    );
    save(
      async () => {
        await ask(setPhoneTopic, { params: { topic }, body: { on } });
        // This phone does it at once. The others hear it from our server.
        if (topic === "lock_screen") await lookAtLockScreen().catch(() => undefined);
      },
      () => void renew(getPhoneTopics),
    );
  };
  return (
    <Page title="Notifications" home={paths.notices}>
      {me === null ? (
        <TroubleCard
          trouble="sign_in"
          text="Notices are about your orders and your coffee, so they need an account."
          again={() => undefined}
        />
      ) : (
        <Loaded of={page}>
          {({ quiet }) => (
            <>
              {may === "no" ? <Blocked /> : may === "not_asked" ? <NotYet after={look} /> : null}
              <Wrong>{wrong}</Wrong>
              {GROUPS.map(({ title, lines }) => (
                <Rows key={title} title={title}>
                  {lines.map((l) => (
                    <Row
                      key={l.topic}
                      title={l.title}
                      sub={l.sub}
                      control={
                        <Switch
                          label={l.title}
                          on={may === "yes" && isOn(l.topic)}
                          off={may !== "yes"}
                          onChange={(on) => change(l.topic, on)}
                        />
                      }
                    />
                  ))}
                </Rows>
              ))}
              <Rows note="At most one notice a day besides your orders. What is unsafe to drink always comes through.">
                <Row title="Quiet hours" end={`${hourName(quiet.from)} to ${hourName(quiet.until)}`} />
              </Rows>
            </>
          )}
        </Loaded>
      )}
    </Page>
  );
}

function Blocked() {
  return (
    <Card gap={14}>
      <Box gap={6}>
        <T k="h2">Your phone is blocking them.</T>
        <T tone="soft">
          Turn on notifications for Eight Blocks in the phone’s settings. Until then we email you.
        </T>
      </Box>
      <Button onPress={() => void Linking.openSettings()}>Open phone settings</Button>
    </Card>
  );
}

function NotYet({ after }: { readonly after: () => void }) {
  const { busy, wrong, run } = usePress();
  return (
    <Card gap={14}>
      <Box gap={6}>
        <T k="h2">They are not on yet.</T>
        <T tone="soft">Your phone asks you once. Until then we email you.</T>
      </Box>
      <Wrong>{wrong}</Wrong>
      <Button busy={busy} onPress={() => void run(() => registerPhone("ask")).then(after)}>
        Turn on notifications
      </Button>
    </Card>
  );
}

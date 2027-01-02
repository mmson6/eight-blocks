import {
  getPhoneAlerts,
  setOffToday,
  setPhoneAlerts,
  setVacation,
  type TeamTopic,
} from "@eightblocks/contracts";
import { plainDate } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { know, renew, useAsk } from "@eightblocks/phone/api/query";
import { useAtOnce } from "@eightblocks/phone/api/use-at-once";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { DayPick } from "@eightblocks/phone/kit/month";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { byOs, isIphone } from "@eightblocks/phone/look/os";
import { useMayNotify } from "@eightblocks/phone/me/phone";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Linking } from "react-native";
import { Pane } from "../kit/pane";
import { Hint, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { registerPhone } from "../out/this-phone";
import { paths } from "../paths";
import { askPulse, beat } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";

/** The second group: money and weeks. The others are about bags and people. */
const ABOUT_MONEY: readonly TeamTopic[] = ["week", "money", "payout"];

/** What comes to this phone, for this person and this shop (8.7). If the phone does not let us, it says so first (8.8). */
export function AlertsPage() {
  const isShops = useTablet() !== null;
  const [may, look] = useMayNotify();
  const [isFine, setIsFine] = useState(false);
  if (isShops)
    return (
      <Pane title="Alerts" home={paths.shop}>
        <T k="body" tone="soft">
          This one belongs to the shop. What rings on it stands behind its name at the top, and each person
          sets the alerts of their own phone there.
        </T>
      </Pane>
    );
  if (may === "no" && !isFine) return <Off onFine={() => setIsFine(true)} />;
  return <Topics may={may} after={look} />;
}

function Off({ onFine }: { readonly onFine: () => void }) {
  const { work } = useShop();
  const what = useShape() === "phone" ? "phone" : byOs("iPad", "tablet");
  return (
    <Pane
      home={paths.shop}
      footer={
        <>
          <Button large onPress={() => void Linking.openSettings()}>
            Open the settings
          </Button>
          <Button kind="plain" onPress={onFine}>
            Email is enough
          </Button>
        </>
      }
    >
      <Box gap={14} pt={20}>
        <Tile icon="bellOff" shade="amber" size={72} />
        <T k="h1">{`Your ${what} does not let us ring.`}</T>
        <T k="body" tone="soft">
          Then questions with a deadline come by email, and you may see them late. We need an answer within{" "}
          {work.promises.shopHours} hours.
        </T>
      </Box>
    </Pane>
  );
}

function Topics({
  may,
  after,
}: {
  readonly may: "yes" | "no" | "not_asked" | null;
  readonly after: () => void;
}) {
  const { shop } = useShop();
  const input = { params: { shop } };
  const of = useAsk(getPhoneAlerts, input, { keep: true, fresh: 30 });
  const { wrong, save } = useAtOnce();
  const press = usePress();
  const change = (topic: TeamTopic, on: boolean) => {
    const before = of.data;
    if (!before) return;
    know(getPhoneAlerts, input, {
      ...before,
      alerts: before.alerts.map((a) => (a.topic === topic ? { ...a, on } : a)),
    });
    save(
      () => ask(setPhoneAlerts, { ...input, body: { [topic]: on } }),
      () => void renew(getPhoneAlerts),
    );
  };
  return (
    <Pane title="Alerts" home={paths.shop} gap={14} onRefresh={() => of.refetch()}>
      {may === "not_asked" ? (
        <Card gap={12}>
          <T k="h2">They are not on yet.</T>
          <T tone="soft">{`${isIphone ? "Your device" : "Android"} asks you once. Until then everything comes by email.`}</T>
          <Wrong>{press.wrong}</Wrong>
          <Button busy={press.busy} onPress={() => void press.run(() => registerPhone("ask")).then(after)}>
            Turn them on
          </Button>
        </Card>
      ) : null}
      <Loaded of={of} needs="Your alerts">
        {(p) => {
          // One that is younger than this version has no words here yet.
          const alerts = p.alerts.filter((a) => a.topic in w.TEAM_TOPICS);
          const line = ({ topic, on }: (typeof p.alerts)[number]) => (
            <Row
              key={topic}
              title={w.TEAM_TOPICS[topic].name}
              sub={w.topicSub(topic, p.hasTablet) || undefined}
              control={
                <Switch
                  label={w.TEAM_TOPICS[topic].name}
                  on={on && may !== "no"}
                  off={may === "no"}
                  onChange={(yes) => change(topic, yes)}
                />
              }
            />
          );
          return (
            <>
              <Rows>{alerts.filter((a) => !ABOUT_MONEY.includes(a.topic)).map(line)}</Rows>
              <Rows>{alerts.filter((a) => ABOUT_MONEY.includes(a.topic)).map(line)}</Rows>
              <Wrong>{wrong}</Wrong>
              <Quiet until={p.vacationUntil} isLast={!p.someoneElseCanAnswer} />
            </>
          );
        }}
      </Loaded>
    </Pane>
  );
}

const LONGEST_VACATION = 120;
function Quiet({ until, isLast }: { readonly until: string | null; readonly isLast: boolean }) {
  const { work } = useShop();
  const { busy, wrong, run } = usePress();
  const [isOpen, setIsOpen] = useState(false);
  const offToday = useAtOnce();
  const isAway = until !== null && until >= work.today;
  const set = (day: string | null) =>
    run(async () => {
      await ask(setVacation, { body: { until: day === null ? null : plainDate(day) } });
      await renew(getPhoneAlerts);
      setIsOpen(false);
      say(day ? `Quiet until ${w.dateName(day)}.` : "Welcome back.");
    });
  return (
    <>
      <Rows inset={62}>
        <OffToday save={offToday.save} />
        <Unfold
          title={isAway ? `Quiet until ${w.dateName(until)}` : "On vacation?"}
          sub={isAway ? "Your phone says nothing until then" : "Quiet until the day you choose"}
          picture={<Tile icon="sun" shade={isAway ? "blue" : "gray"} />}
          isOpen={isOpen}
          onPress={() => setIsOpen(!isOpen)}
        >
          {isAway ? (
            <Button kind="soft" small busy={busy} onPress={() => void set(null)}>
              I am back
            </Button>
          ) : (
            <DayPick
              today={work.today}
              value={null}
              from={w.plusDays(work.today, 1)}
              until={w.plusDays(work.today, LONGEST_VACATION)}
              what="Quiet until"
              onChange={(on) => void set(on)}
            />
          )}
        </Unfold>
        <Row
          title="Quiet from 9:00 pm to 6:00 am"
          sub="Except for somebody at the counter, a bag to set aside, a stopped coffee, and what you asked for"
          picture={<Tile icon="moon" />}
        />
      </Rows>
      {isOpen && isLast ? (
        <Hint icon="people" shade="amber">
          Nobody else on your team can answer our questions. After {work.promises.shopHours} hours without an
          answer we believe the customer, so tell somebody, or invite them.
        </Hint>
      ) : null}
      <Wrong>{wrong ?? offToday.wrong}</Wrong>
    </>
  );
}

/** The button of a notice says the same. Whoever has pressed it by mistake finds it here. */
function OffToday({ save }: { readonly save: ReturnType<typeof useAtOnce>["save"] }) {
  const { shop } = useShop();
  const { pulse } = beat.useNow();
  const [pressed, setPressed] = useState<boolean | null>(null);
  const isOff = pressed ?? pulse?.isOffToday ?? false;
  const change = (off: boolean) => {
    setPressed(off);
    save(
      async () => {
        await ask(setOffToday, { params: { shop }, body: { off } });
        await askPulse(shop);
        setPressed(null);
      },
      () => setPressed(null),
    );
  };
  return (
    <Row
      title="Off today"
      sub="This one says nothing about the counter until tomorrow"
      picture={<Tile icon="bellOff" shade={isOff ? "blue" : "gray"} />}
      control={<Switch label="Off today" on={isOff} onChange={change} />}
    />
  );
}

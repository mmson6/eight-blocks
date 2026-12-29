import { listNotices, type Notice } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Loaded, TroubleCard } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, type RowProps, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useMe } from "@eightblocks/phone/me/me";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import { openOnTheWebsite } from "@eightblocks/phone/platform/web-page";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import { useEffect } from "react";
import { inTheApp } from "../links";
import { paths } from "../paths";

/** Without a coffee, a sign says what it is about. */
const SIGN: Readonly<Record<string, Pick<RowProps, "icon" | "sign">>> = {
  our_answer: { icon: "talk", sign: "green" },
  problem_solved: { icon: "check", sign: "green" },
  receipt: { icon: "receipt", sign: "gray" },
  do_not_drink: { icon: "warning", sign: "red" },
};
const OTHER = { icon: "bell", sign: "blue" } as const;

/** What we told somebody, also what no phone ever showed (App 2.7). */
export function NoticesScreen() {
  const me = useMe();
  const page = useAsk(listNotices, {}, { keep: true, when: Boolean(me) });
  const newest = page.data?.notices[0]?.at;
  const [, setSeen] = useKept<string | null>("seen_notices", null);
  useEffect(() => {
    if (newest) setSeen(newest);
  }, [newest, setSeen]);
  return (
    <Page
      title="Notices"
      home={paths.today}
      right={<Round icon="gear" label="Notification settings" to={paths.noticeSettings} />}
      onRefresh={me ? page.refetch : undefined}
    >
      {me === null ? (
        <TroubleCard
          trouble="sign_in"
          text="What we tell you about your orders and your coffee stands here."
          again={() => undefined}
        />
      ) : (
        <Loaded of={page}>
          {({ today, timeZone, notices }) =>
            notices.length === 0 ? (
              <Card gap={8}>
                <T k="heroSmall">Nothing yet.</T>
                <T k="body" tone="soft">
                  When your coffee roasts, when it is ready, and what we answered: it all stands here.
                </T>
              </Card>
            ) : (
              <Groups notices={notices} today={today} timeZone={timeZone} />
            )
          }
        </Loaded>
      )}
    </Page>
  );
}

const dayBefore = (on: string): string =>
  new Date(Date.parse(`${on}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

function Groups({
  notices,
  today,
  timeZone,
}: {
  readonly notices: readonly Notice[];
  readonly today: string;
  readonly timeZone: string;
}) {
  const yesterday = dayBefore(today);
  const dayOf = (n: Notice) => w.dayAt(n.at, timeZone);
  const groups = [
    ["Today", notices.filter((n) => dayOf(n) >= today)],
    ["Yesterday", notices.filter((n) => dayOf(n) === yesterday)],
    ["Earlier", notices.filter((n) => dayOf(n) < yesterday)],
  ] as const;
  return groups.map(([title, some]) => (
    <Rows key={title} title={title} inset={72}>
      {some.map((n) => {
        const when = title === "Earlier" ? w.monthDay(dayOf(n)) : w.time(n.at, timeZone);
        const page: Href | null = inTheApp(n.opens);
        return (
          <Row
            key={n.id}
            strong
            {...(n.look ? { picture: <Thumb look={n.look} size={44} /> } : (SIGN[n.kind] ?? OTHER))}
            title={n.title}
            // "Your coffee is on time. 9:12 am"
            sub={[n.body && (/[.!?…]$/.test(n.body) ? n.body : `${n.body}.`), when].filter(Boolean).join(" ")}
            {...(page ? { to: page } : { leaves: true, onPress: () => openOnTheWebsite(n.opens) })}
          />
        );
      })}
    </Rows>
  ));
}

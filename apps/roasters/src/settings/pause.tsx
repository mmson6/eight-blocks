import { getRoast, pauseShop, resumeShop, type ShopNow } from "@eightblocks/contracts";
import { LONGEST_PAUSE_DAYS, REMIND_PAUSED_AFTER_DAYS } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { DayPick } from "@eightblocks/phone/kit/month";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { useLeave } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Choice, Hint } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { type Held as HeldNow, mayEnd, wordsOf } from "../today/other-days";

type Until = "tomorrow" | "day" | "open";

/** No new orders for a while (8.2). What is paid goes on. */
export function PausePage() {
  const { work } = useShop();
  const { state } = work;
  const [isChanging, setChanging] = useState(false);
  if (state.is === "open") return <Pause was={null} />;
  if (state.is === "page_only" || state.is === "setting_up") return <NotOpenYet />;
  if (state.is !== "paused") return <Held held={state} />;
  return isChanging ? (
    <Pause
      was={state}
      // On a tablet this page stays, and shows the break again.
      onDone={() => setChanging(false)}
    />
  ) : (
    <Paused pause={state} onChange={() => setChanging(true)} />
  );
}

/** "14 bags on Tuesday, 3 on Thursday" */
function usePaidBags(): string | null {
  const { shop, work } = useShop();
  const plan = useAsk(getRoast, { params: { shop, on: "next" } }, { keep: true, fresh: 60 });
  const some = (plan.data?.days ?? []).filter((d) => d.bags > 0 && d.state.is !== "roasted").slice(0, 3);
  if (some.length === 0) return null;
  return w.list(some.map((d) => `${w.count(d.bags, "bag")} ${w.onWhen(d.on, work.today)}`));
}

/** `was`: they are on a break already, and it gets another end or another line for the customers. */
function Pause({
  was,
  onDone,
}: {
  readonly was: { readonly until: string | null; readonly note: string | null } | null;
  readonly onDone?: () => void;
}) {
  const { shop, work } = useShop();
  const isPhone = useShape() === "phone";
  const leave = useLeave(paths.today);
  const { busy, wrong, run } = usePress();
  const [until, setUntil] = useState<Until>(was ? (was.until ? "day" : "open") : "tomorrow");
  const [chosen, setDay] = useState(was?.until ?? w.plusDays(work.today, 7));
  // The page may have been open since last week.
  const day = chosen > work.today ? chosen : w.plusDays(work.today, 1);
  const [note, setNote, wasSent] = useTyped(was ? "pause-again" : "pause", was?.note ?? "");
  const bags = usePaidBags();
  const pause = () =>
    run(async () => {
      await ask(pauseShop, {
        params: { shop },
        body: {
          until: until === "tomorrow" ? "tomorrow" : until === "day" ? day : null,
          note: note.trim() || null,
        },
      });
      wasSent();
      await renewWork();
      feel.done();
      say(
        until === "tomorrow"
          ? "No new orders until tomorrow morning."
          : until === "day"
            ? `No new orders until ${w.dateName(day)}.`
            : "No new orders from now on.",
      );
      onDone?.();
      leave();
    });
  const line = (key: Until, title: string, sub?: string) => (
    <Row
      key={key}
      title={title}
      sub={sub}
      unmarked
      picture={<Choice on={until === key} />}
      on={until === key}
      onPress={() => {
        feel.tick();
        setUntil(key);
      }}
    />
  );
  return (
    <Pane
      title={was ? "Change your break" : isPhone ? "Pause new orders" : "Takes orders"}
      home={paths.shop}
      leave="close"
      gap={14}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} onPress={() => void pause()}>
            {until === "tomorrow"
              ? "Pause until tomorrow"
              : until === "day"
                ? `Pause until ${w.dateName(day)}`
                : "Pause"}
          </Button>
          <Button kind="plain" to={paths.shopAt("days-off")}>
            Days off instead
          </Button>
        </>
      }
    >
      <Rows inset={58}>
        {line("tomorrow", "Only today", "Orders are on again tomorrow at 8:00 am")}
        {line("day", "Until a day", until === "day" ? w.longDay(day) : "A fair, a repair, a full week")}
        {line("open", "Until I turn it on", `We remind you after ${w.daysLong(REMIND_PAUSED_AFTER_DAYS)}`)}
      </Rows>
      {until === "day" ? (
        <Card>
          <DayPick
            today={work.today}
            value={day}
            from={w.plusDays(work.today, 1)}
            until={w.plusDays(work.today, LONGEST_PAUSE_DAYS)}
            what="Orders are on again on"
            onChange={setDay}
          />
        </Card>
      ) : null}
      <Fields>
        <Field
          name="Your customers see"
          value={note}
          onChange={setNote}
          placeholder="We are at a fair this week. Back on Monday!"
          maxLength={200}
          named
          tall={70}
        />
      </Fields>
      <Hint>
        {`Paid orders go on${bags ? `: ${bags}` : ""}. Regular orders skip a turn, and we tell them why. If you are closed on these days, choose “Days off” instead.`}
      </Hint>
    </Pane>
  );
}

const NotOpenYet = () => (
  <Pane
    title="No orders yet"
    home={paths.shop}
    leave="close"
    footer={
      <Button large to={paths.web("/open")}>
        Go on with opening
      </Button>
    }
  >
    <T k="body" tone="soft">
      Your page takes orders as soon as everything on the list is done. One evening is enough for most of it.
    </T>
  </Pane>
);

function Paused({
  pause: { until, note },
  onChange,
}: {
  readonly pause: Extract<ShopNow, { is: "paused" }>;
  readonly onChange: () => void;
}) {
  const { shop } = useShop();
  const leave = useLeave(paths.today);
  const { busy, wrong, run } = usePress();
  const resume = () =>
    run(async () => {
      await ask(resumeShop, { params: { shop } });
      await renewWork();
      feel.done();
      say("Orders are on again.");
      leave();
    });
  return (
    <Pane
      title={until ? `Paused until ${w.dateName(until)}` : "New orders are paused"}
      home={paths.shop}
      leave="close"
      gap={14}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} onPress={() => void resume()}>
            Take orders again
          </Button>
          <Button kind="plain" onPress={onChange}>
            Change the day
          </Button>
        </>
      }
    >
      <T k="body" tone="soft">
        {until
          ? "What is paid goes on. New orders open again by themselves in the morning of that day."
          : "What is paid goes on. New orders wait until you turn them on."}
      </T>
      {note ? (
        <Card>
          <T k="small" tone="soft">
            Your customers see
          </T>
          <T k="body" w={600}>
            {note}
          </T>
        </Card>
      ) : null}
    </Pane>
  );
}

/** We stopped them, a paper is missing, or the shop leaves: a button here could not turn them on. */
function Held({ held }: { readonly held: HeldNow }) {
  const { work } = useShop();
  const { title, sub, button, page } = wordsOf(held, work);
  return (
    <Pane
      title="No new orders for now"
      home={paths.shop}
      leave="close"
      footer={
        page && !mayEnd(held, work.can) ? null : (
          <Button large to={page ? paths.web(page) : paths.shopAt("help")}>
            {button ?? "Write to us"}
          </Button>
        )
      }
    >
      <T k="body" w={600}>
        {title}
      </T>
      <T k="body" tone="soft">
        {sub}
      </T>
    </Pane>
  );
}

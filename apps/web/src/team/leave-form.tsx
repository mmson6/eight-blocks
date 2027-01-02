"use client";

import { type AnswerOf, type getLeaving, giveNotice, takeNoticeBack } from "@eightblocks/contracts";
import { NOTICE_DAYS } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Check,
  Inline,
  Lined,
  Muted,
  Note,
  Sheet,
  SmallTitle,
  Split,
  Stack,
  Text,
  TextArea,
  Timeline,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Leaving = AnswerOf<typeof getLeaving>;

/** 30 days' notice, no fee, and every date before anybody presses (Web 9.6). */
export function LeaveForm({
  shop,
  leaving,
  over,
  today,
}: {
  readonly shop: string;
  readonly leaving: Leaving;
  /** The last day for new orders is over (`hasEnded`). */
  readonly over: boolean;
  readonly today: string;
}) {
  const router = useRouter();
  const [files, setFiles] = useState(true);
  const [remove, setRemove] = useState(false);
  const [better, setBetter] = useState("");
  const [asking, setAsking] = useState(false);
  const { busy, wrong, run } = useCall();
  const day = (on: string) => w.day(on, today);
  const { givenOn } = leaving;
  const give = () =>
    run(
      async () => {
        await askApi(giveNotice, {
          params: { shop },
          body: { removePage: remove, sendFiles: files, feedback: better.trim() || null },
        });
        setAsking(false);
        router.refresh();
      },
      (error) => (error.details.why === "given" ? "Somebody of your team has given notice already." : null),
    );
  const stay = () =>
    run(async () => {
      await askApi(takeNoticeBack, { params: { shop } });
      router.refresh();
    });
  const gone = givenOn ? leaving.removePage : remove;
  return (
    <Split
      width={320}
      gap={[28, 64]}
      side={
        over ? (
          <Lined className="lined--stack">
            <SmallTitle as="h2">Your numbers and files</SmallTitle>
            <Muted as="p" size={16}>
              Everything of yours stays open to you, and you can take it all with you.
            </Muted>
            <div>
              <ButtonLink look="second" small to={paths.shop(shop, "review/sources")}>
                Open them
              </ButtonLink>
            </div>
          </Lined>
        ) : (
          <Lined className="lined--stack">
            <SmallTitle as="h2">Only need a break?</SmallTitle>
            <Muted as="p" size={16}>
              Pause new orders instead. Everything stays as it is.
            </Muted>
            <div>
              <ButtonLink look="second" small to={paths.shop(shop, "pause")}>
                Pause
              </ButtonLink>
            </div>
          </Lined>
        )
      }
    >
      <Stack gap={22}>
        {givenOn && leaving.fromUs !== null ? (
          <Note
            kind="look"
            title={`We ${over ? "stopped" : "stop"} working together on ${day(leaving.lastOrderOn)}`}
            live={false}
          >
            <Stack gap={8}>
              <span>{leaving.fromUs}</span>
              <span>
                What people have paid for goes on, and you are paid for it as always. Is something of this not
                right? <Inline to={paths.help}>Write to us.</Inline>
              </span>
            </Stack>
          </Note>
        ) : givenOn ? (
          <Note kind="look" title={`You gave notice on ${day(givenOn)}`}>
            <span>
              {leaving.isDone
                ? "Everything is paid. Do you want to come back one day? "
                : over
                  ? "New orders have ended. We finish what is paid, and then your last money comes."
                  : "Your page takes orders until the last day. You can change your mind until then."}
              {leaving.isDone ? <Inline to={paths.help}>Write to us.</Inline> : null}
            </span>
          </Note>
        ) : (
          <Text as="p" size={17}>
            You can stop any time, with {NOTICE_DAYS} days’ notice and no fee.
          </Text>
        )}
        <Timeline
          steps={[
            {
              name: "Last day for new orders",
              detail: day(leaving.lastOrderOn),
              state: over ? "done" : "next",
            },
            {
              name: "Your last orders go out",
              detail: `By ${day(leaving.lastOut)}`,
              state: leaving.isDone ? "done" : over ? "next" : "later",
            },
            {
              name: "Last payout and statement",
              detail: `${day(leaving.lastPayout)}. Two weeks later than usual, because a customer can still report a problem`,
              state: leaving.isDone ? "done" : "later",
            },
            gone
              ? {
                  name: "Your page goes away",
                  detail: "Nobody finds it anymore",
                  state: leaving.isDone ? "done" : "later",
                }
              : {
                  name: "Your page goes back to public facts",
                  detail: "Name, address, hours. No photos, no coffees",
                  state: leaving.isDone ? "done" : "later",
                },
          ]}
        />
        {givenOn ? (
          <>
            <Wrong>{wrong}</Wrong>
            {over || leaving.fromUs !== null ? null : (
              <div>
                <Button look="second" busy={busy} onClick={() => void stay()}>
                  Stay after all
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <Stack gap={4}>
              <Check
                checked={files}
                onChange={(e) => setFiles(e.target.checked)}
                sub="Only customers who are yours. The ones we brought stay with us."
              >
                Send me my customers, orders and statements as files
              </Check>
              <Check checked={remove} onChange={(e) => setRemove(e.target.checked)}>
                Remove my page completely
              </Check>
            </Stack>
            <TextArea
              label="What should we have done better?"
              optional
              rows={3}
              maxLength={2000}
              value={better}
              onChange={(e) => setBetter(e.target.value)}
            />
            <div className="row row--wrap" style={{ gap: 12 }}>
              <Button look="danger" full="phone" onClick={() => setAsking(true)}>
                Give notice
              </Button>
              <ButtonLink look="second" full="phone" to={paths.shop(shop, "team")}>
                Stay
              </ButtonLink>
            </div>
          </>
        )}
      </Stack>
      {asking ? (
        <Sheet title="Give notice?" onClose={() => setAsking(false)}>
          <Stack gap={18}>
            <Text as="p" size={16}>
              New orders end after {day(leaving.lastOrderOn)}. You can take it back until that day.
            </Text>
            <Wrong>{wrong}</Wrong>
            <Button look="danger" full busy={busy} onClick={() => void give()}>
              Yes, give notice
            </Button>
            <Button look="second" full onClick={() => setAsking(false)}>
              Not now
            </Button>
          </Stack>
        </Sheet>
      ) : null}
    </Split>
  );
}

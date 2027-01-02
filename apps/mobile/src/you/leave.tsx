import {
  type AnswerOf,
  deleteAccount,
  getAccount,
  type InputOf,
  listRegularOrders,
  lookAtLeaving,
} from "@eightblocks/contracts";
import { paths as onTheWeb } from "@eightblocks/contracts/paths";
import { FORGET_AFTER_DAYS } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { feel } from "@eightblocks/phone/platform/feel";
import { openOnTheWebsite } from "@eightblocks/phone/platform/web-page";
import * as w from "@eightblocks/words";
import { useRouter } from "expo-router";
import { useState } from "react";
import { NeedsAccount } from "../me/needs-account";
import { forgetPerson } from "../me/whose";
import { paths } from "../paths";

type Leaving = AnswerOf<typeof lookAtLeaving>;
type Because = NonNullable<InputOf<typeof deleteAccount>["body"]["because"]>;

/** What goes, and what still arrives (App 8.33). */
export function LeaveScreen() {
  const me = useMe();
  const page = useAsk(lookAtLeaving, {}, { when: Boolean(me), fresh: 0 });
  if (me === null) return <NeedsAccount title="Delete my account" />;
  const owns = page.data?.owns[0];
  return (
    <Page
      title={owns ? `${owns.name} needs an owner` : "Delete my account"}
      home={paths.privacy}
      footer={
        page.data && !owns ? (
          <Button kind="dangerSoft" to={paths.leaveWhy}>
            Continue
          </Button>
        ) : null
      }
    >
      <Loaded of={page}>{(l) => (owns ? <NeedsOwner leaving={l} /> : <WhatGoes leaving={l} />)}</Loaded>
    </Page>
  );
}

function WhatGoes({ leaving: l }: { readonly leaving: Leaving }) {
  const account = useAsk(getAccount, {}, { keep: true }).data;
  const regular = useAsk(listRegularOrders, {}, { keep: true }).data?.regular.length ?? 0;
  return (
    <>
      <T k="body" tone="soft">
        This removes your name, addresses, cards, points, shelf and notes. It cannot be undone. Only the
        amounts of your orders stay in our books, without your name, because tax law asks for it.
      </T>
      <Rows>
        {l.onTheWay > 0 ? (
          <Row
            icon="box"
            sign="brown"
            strong
            title={`${w.count(l.onTheWay, "order")} ${l.onTheWay === 1 ? "is" : "are"} on the way`}
            sub={l.onTheWay === 1 ? "It still arrives. You can pick it up by name" : "They still arrive"}
            to={paths.orders}
          />
        ) : null}
        {l.notFinished > 0 ? (
          <Row
            icon="talk"
            sign="gray"
            title={`${w.count(l.notFinished, "order")} ${l.notFinished === 1 ? "is" : "are"} not finished`}
            sub="Our answer, or money that goes back to you, still comes"
            to={paths.orders}
          />
        ) : null}
        {account && account.points > 0 ? (
          <Row
            icon="star"
            sign="yellow"
            title={`${w.count(account.points, "point")} go away`}
            sub={`Worth ${w.usd(account.pointsWorthCents)}`}
            to={paths.points}
          />
        ) : null}
        {regular > 0 ? (
          <Row
            icon="repeat"
            sign="brown"
            title={regular === 1 ? "1 regular order stops" : `${regular} regular orders stop`}
            to={paths.regulars}
          />
        ) : null}
      </Rows>
      {l.endsFor.length > 0 ? (
        <T tone="soft">
          {`Nobody else orders for ${w.list(l.endsFor.map((c) => c.name))}. ${l.endsFor.length === 1 ? "Its" : "Their"} regular orders end today, and an invoice that is open is still due.`}
        </T>
      ) : null}
    </>
  );
}

/** Somebody has to run a shop. Handing it over or closing it is a matter of the website. */
function NeedsOwner({ leaving: l }: { readonly leaving: Leaving }) {
  const [shop] = l.owns;
  return (
    <>
      <T k="body" tone="soft">
        {`You are the only owner of ${w.list(l.owns.map((s) => s.name))}. Hand ${l.owns.length === 1 ? "it" : "them"} to somebody else, or stop selling here. Then you can delete your account.`}
      </T>
      <Button icon="out" onPress={() => openOnTheWebsite(onTheWeb.shop(shop?.slug ?? "", "team"))}>
        Open the website
      </Button>
    </>
  );
}

const WHY: readonly (readonly [Because, string])[] = [
  ["too_many_messages", "Too many notices"],
  ["buys_elsewhere", "I buy coffee somewhere else"],
  ["too_expensive", "It is too expensive"],
  ["no_roaster_near", "No roaster near me"],
  ["second_account", "I made a second account"],
];

/** "Is there something we can fix?" (App 8.34), and the question before it happens (8.35). */
export function LeaveWhyScreen() {
  const router = useRouter();
  const [because, setBecause] = useState<Because | null>(null);
  const { busy, wrong, run } = usePress();
  const go = () =>
    void run(
      async () => {
        await ask(deleteAccount, { body: { because } });
        await forgetPerson();
      },
      (error) =>
        error.code === "changed_meanwhile"
          ? "Your bank is looking at a payment of yours right now. Please try again in a few minutes."
          : null,
    ).then((isGone) => {
      if (!isGone) return;
      router.dismissTo(paths.today);
      router.replace(paths.left);
    });
  const askOnceMore = () =>
    askUser({
      title: "Delete your account?",
      text: "We send a last email when it is done. Order amounts stay in our books without your name, because tax law asks for it.",
      buttons: [
        { name: "Keep it", kind: "cancel" },
        { name: "Delete", kind: "danger", run: go },
      ],
    });
  return (
    <Page
      title="Is there something we can fix?"
      home={paths.leave}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button kind="dangerSoft" onPress={askOnceMore} busy={busy}>
            Continue
          </Button>
        </>
      }
    >
      <Rows note="Optional. Skip it if you like.">
        {WHY.map(([key, title]) => (
          <Row
            key={key}
            title={title}
            on={because === key}
            onPress={() => {
              feel.tick();
              setBecause(because === key ? null : key);
            }}
          />
        ))}
      </Rows>
      {because === "too_many_messages" ? (
        <Rows>
          <Row icon="bell" title="Only turn off the notices" to={paths.noticeSettings} />
        </Rows>
      ) : null}
    </Page>
  );
}

/** App 8.36. */
export function LeftScreen() {
  const router = useRouter();
  return (
    <Page leave="none" tall footer={<Button onPress={() => router.dismissTo(paths.today)}>Close</Button>}>
      <Box gap={10} pt={12}>
        <T k="h1" style={{ fontSize: byOs(36, 34), lineHeight: byOs(40, 38) }}>
          Your account is deleted.
        </T>
        <T k="body" tone="soft">
          Thank you for drinking local. Orders on the way still arrive. We forget your name and address{" "}
          {FORGET_AFTER_DAYS} days after the last one.
        </T>
      </Box>
    </Page>
  );
}

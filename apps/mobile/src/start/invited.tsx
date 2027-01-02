import { getInvite, howItWorks, openInvite } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { useGo } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { OwnBag } from "../kit/own-bags";
import { useHere } from "../me/visitor";
import { paths } from "../paths";

/** The link of a friend (App 1.4). This phone remembers whose it was, and the first payment then counts for both. */
export function InvitedScreen() {
  const { word = "" } = useLocalSearchParams<{ word: string }>();
  const go = useGo();
  const router = useRouter();
  const here = useHere();
  const page = useAsk(getInvite, { params: { word } });
  const how = useAsk(
    howItWorks,
    { query: here ? { market: here.market } : {} },
    { when: here !== null },
  ).data;
  const isNew = page.data?.you === "new";
  useEffect(() => {
    if (!isNew) return;
    keep("invite", word);
    void ask(openInvite, { params: { word } }).catch(() => undefined);
  }, [isNew, word]);

  const field = fieldOf("raspberry");
  const start = () => (keptValue("welcomed") ? router.dismissTo(paths.shop) : go(paths.where));
  if (!page.data)
    return (
      <Page leave="close" home={paths.today}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  const { from, points, worthCents, you } = page.data;
  const friend = from || "A friend";
  if (you !== "new")
    return (
      <Page
        leave="close"
        home={paths.today}
        title={you === "sender" ? "This is your own link." : "You know us already."}
        footer={<Button to={paths.invite}>{you === "sender" ? "Send it" : "Get my link"}</Button>}
      >
        <T k="body" tone="soft">
          {you === "sender"
            ? `Send it to a friend. When they have their first coffee, both of you get ${points} points.`
            : `The link of ${friend} is for people who have never ordered here. Your own one brings you ${points} points for each friend.`}
        </T>
      </Page>
    );
  return (
    <Page
      field={field}
      leave="close"
      home={paths.today}
      tall
      footer={
        <Button kind="dark" onPress={start}>
          Get started
        </Button>
      }
    >
      <Box gap={12}>
        <T tone="soft" w={600}>{`From ${friend}`}</T>
        <T k="hero">{`Your first bag comes with ${points} points.`}</T>
        <T tone="soft">
          {`That is ${w.usd(worthCents)}, once your first order arrives.${how?.firstOrderCents ? ` It adds to the ${w.usd(how.firstOrderCents)} off at every new roaster.` : ""}`}
        </T>
      </Box>
      <Box at="center" pt={6}>
        <OwnBag of="pink" height={400} />
      </Box>
    </Page>
  );
}

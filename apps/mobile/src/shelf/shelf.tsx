import { getPhoneTopics, type ShelfBag, setPhoneTopic } from "@eightblocks/contracts";
import { SAY_IT_DAYS_BEFORE } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Hero } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Round } from "@eightblocks/phone/kit/round";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { YouSign } from "../kit/tops";
import { LASTS_PHOTO } from "../look/photos";
import { registerPhone } from "../me/this-phone";
import { paths } from "../paths";
import { ShelfCard } from "./shelf-cards";
import { useShelf } from "./use-shelf";
import { ageLine, type Next, orderBy, type Shelf } from "./words";

/** The coffee at home (App 6.1), and before there is any (6.2). */
export function ShelfScreen() {
  const me = useMe();
  const page = useShelf();
  const s = page.data;
  const isEmpty = me === null || (s !== undefined && s.bags.length === 0);
  return (
    <Page
      isTab
      leave="none"
      title="Shelf"
      sub={s && !isEmpty ? w.longDay(s.today) : undefined}
      right={
        <>
          <Round icon="camera" label="Scan a bag" to={me ? paths.scan : paths.signin("/scan")} />
          <YouSign />
        </>
      }
      {...(me ? { onRefresh: page.refetch } : {})}
    >
      {isEmpty ? (
        <EmptyShelf isSignedIn={Boolean(me)} tried={s?.tried ?? 0} />
      ) : (
        <Loaded of={page}>{(shelf) => <Bags shelf={shelf} />}</Loaded>
      )}
    </Page>
  );
}

function Bags({ shelf: { bags, today, next, tried } }: { readonly shelf: Shelf }) {
  const low = next?.hurry ? bags.find((b) => b.id === next.bag) : undefined;
  // What is in the freezer waits below what somebody drinks now.
  const order = [...bags].sort((a, b) => Number(a.state === "frozen") - Number(b.state === "frozen"));
  return (
    <>
      {low && next ? <LowBag bag={low} next={next} today={today} /> : null}
      <Box gap={14}>
        {order
          .filter((b) => b !== low)
          .map((b) => (
            <ShelfCard key={b.id} bag={b} today={today} />
          ))}
      </Box>
      <AskToTell />
      <Below tried={tried} />
    </>
  );
}

const Below = ({ tried }: { readonly tried: number }) => (
  <Rows>
    {tried > 0 ? (
      <Row icon="clock" sign="gray" title="What I have tried" end={String(tried)} to={paths.tried} />
    ) : null}
    <Row icon="cup" sign="brown" title="Brew guides" to={paths.brewGuides} />
  </Rows>
);

/** "3 days left. Order by 6:00 pm today." (App 6.14) */
function LowBag({
  bag: b,
  next: n,
  today,
}: {
  readonly bag: ShelfBag;
  readonly next: Next;
  readonly today: string;
}) {
  const left = Math.max(0, (Date.parse(n.on) - Date.parse(today)) / 86_400_000);
  const over = left === 0 ? "The last cups" : `${w.count(left, "day")} left`;
  return (
    <Hero
      look={b.look}
      over={over}
      title={orderBy(n, today)}
      sub={n.same ? undefined : `${w.shortCoffee(n.coffee.name)} comes in time`}
      aside={
        <Box gap={4}>
          <T k="dateLarge">{b.daysOld}</T>
          <T k="small" tone="soft">
            {ageLine(b, today).split(",")[0]}
          </T>
        </Box>
      }
      to={paths.shelfBag(b.id)}
      alt={w.shortCoffee(b.name)}
    >
      <Button kind="white" flex to={paths.buyAgain(n.coffee.shop.slug, n.coffee.slug, b.id)}>
        {`${n.same ? "Buy again" : "Buy it"}, ${w.price(n.coffee.priceCents)}`}
      </Button>
    </Hero>
  );
}

/** Once, as soon as there is a bag that can run out (App 0.8: "Asked once, on the shelf"). */
function AskToTell() {
  const topics = useAsk(getPhoneTopics, {}, { keep: true, fresh: 300 });
  const { busy, wrong, run } = usePress();
  const topic = topics.data?.topics.find((t) => t.topic === "runs_out");
  if (!topic || topic.said) return null;
  const answer = (on: boolean) =>
    run(async () => {
      if (on) await registerPhone("ask");
      await ask(setPhoneTopic, { params: { topic: "runs_out" }, body: { on } });
      await renew(getPhoneTopics);
    });
  return (
    <Card gap={14}>
      <Box gap={6}>
        <T k="h3">Shall we tell you before it runs out?</T>
        <T k="small" tone="soft">
          About {w.daysLong(SAY_IT_DAYS_BEFORE)} before, and only if a roast is still in time. One notice for
          each bag.
        </T>
      </Box>
      <Wrong>{wrong}</Wrong>
      <Box row gap={10}>
        <Button small flex kind="soft" onPress={() => void answer(false)} off={busy}>
          No
        </Button>
        <Button small flex onPress={() => void answer(true)} busy={busy}>
          Yes, tell me
        </Button>
      </Box>
    </Card>
  );
}

function EmptyShelf({ isSignedIn, tried }: { readonly isSignedIn: boolean; readonly tried: number }) {
  return (
    <>
      <Card gap={14}>
        <T k="heroSmall">Your coffee shows up here.</T>
        <T k="body" tone="soft">
          {isSignedIn
            ? "Everything you buy lands on the shelf by itself, with its roast date and how to brew it. Have a bag from somewhere else? Scan it."
            : "Everything you buy lands on the shelf by itself, with its roast date and how to brew it. Sign in, and what you bought before is here."}
        </T>
        {isSignedIn ? (
          <Button icon="camera" to={paths.scan}>
            Scan a bag
          </Button>
        ) : (
          <Button to={paths.signin("/shelf")}>Sign in</Button>
        )}
      </Card>
      {tried > 0 ? null : (
        <View style={{ height: 240, borderRadius: byOs(32, 28), overflow: "hidden" }}>
          <Photo source={LASTS_PHOTO[30]} style={{ width: "100%", height: "100%" }} alt="" />
        </View>
      )}
      <Below tried={tried} />
    </>
  );
}

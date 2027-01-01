"use client";

import {
  type ApiError,
  type NewsAbout,
  type NewsPage,
  sendNews,
  takeNewsBack,
  testNews,
} from "@eightblocks/contracts";
import { NEWS_IN_30_DAYS } from "@eightblocks/core/live";
import {
  Button,
  Line,
  Lines,
  Muted,
  Note,
  P,
  Photo,
  Row,
  Select,
  Split,
  Stack,
  Text,
  TextArea,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";

const LONGEST = 400;
const says = (error: ApiError): string | null => {
  const why = (error.details as { why?: string }).why;
  if (why === "leads_elsewhere")
    return "Leave out web addresses, emails and phone numbers. The button leads to your page here.";
  if (why === "no_coffee") return "This coffee cannot be bought right now. Pick another one.";
  if (why === "two_a_month") return `You have written ${w.times(NEWS_IN_30_DAYS)} in 30 days already.`;
  if (why === "went_out") return "It went out a moment ago, so it cannot be taken back.";
  if (error.code === "shop_paused") return "Turn your orders on first, so somebody can buy it.";
  return null;
};

/** What followers will read, beside the words that make it (Web 13.2). */
export function NewsToFollowers({
  shop,
  name,
  email,
  page,
}: {
  readonly shop: string;
  readonly name: string;
  /** Where a test goes. */
  readonly email: string;
  readonly page: NewsPage;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [about, setAbout] = useState<NewsAbout>("new_coffee");
  const [coffeeId, setCoffeeId] = useState(page.coffees[0]?.id ?? "");
  const [body, setBody] = useState("");
  const [pressed, setPressed] = useState<"send" | "test" | "back" | null>(null);
  const [done, setDone] = useState("");
  const closed = about === "closed_days";
  const coffee = closed ? undefined : page.coffees.find((c) => c.id === coffeeId);
  const day = w.day(page.goesOutOn, page.today);
  const when = w.when(page.goesOutOn, page.today) === "tomorrow" ? "tomorrow" : day;
  const wish = { about, coffeeId: closed ? null : coffeeId || null, body: body.trim() };

  const go = (what: "send" | "test") => {
    setDone("");
    if (body.trim() === "") return setWrong("Write a line first.");
    setPressed(what);
    void run(async () => {
      await askApi(what === "send" ? sendNews : testNews, { params: { shop }, body: wish });
      if (what === "test") return setDone(`We sent a test to ${email}. Nobody else got it.`);
      setBody("");
      setDone(`It goes out ${when} at 8:00 am. Until then you can take it back.`);
      router.refresh();
    }, says);
  };
  const takeBack = (id: string) => {
    setDone("");
    setPressed("back");
    void run(async () => {
      await askApi(takeNewsBack, { params: { shop, id } });
      router.refresh();
    }, says);
  };

  return (
    <Stack gap={[40, 56]}>
      <Split
        width={380}
        gap={[28, 48]}
        side={
          <Stack gap={12} as="section" className="lined">
            <Muted size={14}>What they get</Muted>
            <Title>{w.newsTitle(about, name)}</Title>
            {coffee ? <Photo photo={coffee.photo} name={coffee.name} height={180} /> : null}
            <P size={15} style={{ whiteSpace: "pre-wrap" }}>
              {body.trim() || "Your words stand here."}
            </P>
            <span className="btn btn--full" aria-hidden="true">
              See it
            </span>
          </Stack>
        }
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            go("send");
          }}
        >
          <Stack gap={18}>
            <Select
              label="What is it about"
              value={about}
              onChange={(e) => setAbout(e.target.value as NewsAbout)}
              options={Object.entries(w.NEWS_ABOUT).map(([value, label]) => ({ value, label }))}
            />
            {closed ? null : page.coffees.length > 0 ? (
              <Select
                label="Coffee"
                value={coffeeId}
                onChange={(e) => setCoffeeId(e.target.value)}
                options={page.coffees.map((c) => ({ value: c.id, label: c.name }))}
              />
            ) : (
              <Note kind="look" title="No coffee can be bought right now" live={false}>
                <span>Put one on sale first, or write about closed days.</span>
              </Note>
            )}
            <TextArea
              label="Your words"
              rows={4}
              maxLength={LONGEST}
              value={body}
              help={`${LONGEST - body.length} letters left`}
              onChange={(e) => {
                setBody(e.target.value);
                setWrong("");
              }}
            />
            {page.mayWriteAt ? (
              <Note kind="look" title={`You wrote ${w.times(NEWS_IN_30_DAYS)} in 30 days`} live={false}>
                <span>
                  The next one can go out after {w.dayAndTime(page.mayWriteAt, page.timeZone, page.today)}.
                </span>
              </Note>
            ) : page.readers === 0 ? (
              <Note kind="look" title="Nobody would get it yet" live={false}>
                <span>
                  It goes to people who follow you and want news. They follow you on your page, or with your
                  code by the register.
                </span>
              </Note>
            ) : null}
            <Wrong>{wrong}</Wrong>
            {done ? (
              <Text as="p" role="status" strong>
                {done}
              </Text>
            ) : null}
            <Row gap={10} wrap>
              <Button
                type="submit"
                busy={busy && pressed === "send"}
                disabled={page.mayWriteAt !== null || page.readers === 0}
              >
                Send to {w.count(page.readers, "follower")}
              </Button>
              <Button look="second" busy={busy && pressed === "test"} onClick={() => go("test")}>
                Send me a test
              </Button>
            </Row>
            <Muted as="p" size={14}>
              It goes out {when} at 8:00 am. {w.sentence(w.numberWord(NEWS_IN_30_DAYS))} a month at most, so
              people keep reading them. Whoever hears about a roast that morning gets it the day after.
            </Muted>
          </Stack>
        </form>
      </Split>
      {page.news.length > 0 ? (
        <Stack gap={8} as="section">
          <Title>What you wrote</Title>
          <Lines label="What you wrote">
            {page.news.map((n) => (
              <Line
                key={n.id}
                title={`${w.NEWS_ABOUT[n.about]}${n.coffee ? `: ${n.coffee}` : ""}`}
                sub={
                  <>
                    {n.waits
                      ? `Goes out ${w.day(n.goesOutOn, page.today)}, 8:00 am`
                      : `${w.day(n.goesOutOn, page.today)}, read by ${w.count(n.people, "follower")} at most`}
                    <br />
                    {n.body}
                  </>
                }
              >
                {n.waits ? (
                  <Button
                    look="second"
                    small
                    busy={busy && pressed === "back"}
                    onClick={() => takeBack(n.id)}
                  >
                    Take it back
                  </Button>
                ) : null}
              </Line>
            ))}
          </Lines>
        </Stack>
      ) : null}
    </Stack>
  );
}

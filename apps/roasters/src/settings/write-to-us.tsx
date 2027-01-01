import { listShopTalks, writeToUs } from "@eightblocks/contracts";
import { isTalkNews, isTalkOver } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { Bubble } from "../kit/bubble";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";

/** What we said last week is still there. Everything else is on the website. */
const LAST = 8;

/** A question to us, and our answer at the same place (8.13). Nobody knows who asks on a tablet of the shop, so there everybody reads the answer. */
export function WriteToUsSheet() {
  const { shop, work } = useShop();
  const isShops = useTablet() !== null;
  const { data } = useAsk(listShopTalks, { params: { shop } }, { keep: true, fresh: 5, every: 15 });
  const [text, setText, sent] = useTyped("us", "");
  const { busy, wrong, run } = usePress();
  const talk = data?.talks.find((t) => !isTalkOver(t.state));
  // Our last word can be that nothing is left to say. It has to stand here all the same.
  const shown = talk ?? data?.talks.find((t) => isTalkNews(t.state));
  const send = () =>
    run(async () => {
      await ask(writeToUs, { body: { body: text.trim(), shop, ...(talk ? { talkId: talk.id } : {}) } });
      await renew(listShopTalks);
      sent();
      setText("");
      feel.done();
    });
  const hours = w.count(work.promises.answerHours, "working hour");
  return (
    <Sheet
      title="Write to us"
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button large busy={busy} off={text.trim().length < 2} onPress={() => void send()}>
            Send it
          </Button>
        </>
      }
    >
      {shown ? (
        <Box gap={12}>
          {shown.lines.slice(-LAST).map((l) => (
            <Bubble
              key={l.at}
              isOurs={l.author === "customer"}
              sub={`${w.dayAndTime(l.at, work.timeZone, work.today)}${l.author === "customer" ? "" : ", by Eight Blocks"}`}
            >
              {w.talkLine(l.body, "you")}
            </Bubble>
          ))}
        </Box>
      ) : null}
      <Fields>
        <Field
          name="Your question"
          value={text}
          onChange={setText}
          placeholder={talk ? "Write back" : "What can we do for you?"}
          autoFocus={!talk}
          maxLength={4000}
          tall
        />
      </Fields>
      <T k="small" tone="soft">
        {talk?.state.is === "open"
          ? talk.state.isLate
            ? "We have it. It takes longer than we said, and we answer as soon as we can."
            : `We have it, and answer by ${w.dayAndTime(talk.state.answerBy, work.timeZone, work.today)}.`
          : `A person answers within ${hours}, Monday to Friday. The answer comes here${isShops ? ", for everybody in the shop" : ", and by email"}.`}
      </T>
    </Sheet>
  );
}

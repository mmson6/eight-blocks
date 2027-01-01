import { type AnswerOf, getShopStop, reopenBatch, tickStopStep } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Linking } from "react-native";
import { Pane } from "../kit/pane";
import { Badge, Hint, Num, PartsBar, Tick, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { printSign } from "../print/sign";
import { usePersonPress } from "../shop/person-press";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";

type Stop = AnswerOf<typeof getShopStop>;
type Step = Stop["steps"][number]["step"];
const NAMES: Readonly<Record<Step, { readonly title: string; readonly text: string }>> = {
  shelf: { title: "Take the bags off the shelf", text: "Here they are off sale already" },
  cafes: { title: "Call the cafés", text: "They pour it all day" },
  own_website: { title: "Write to the people from your website", text: "Copy the text" },
  counter_sign: { title: "Hang the sign at the counter", text: "Print it. It stays for two weeks" },
  written_down: { title: "Write down what became of the beans", text: "So you find it next time" },
};

/** Who has read it, what they chose, and what is left to do (4.16). */
export function StoppedPage({ id = "" }: { readonly id?: string }) {
  const { shop } = useShop();
  const stop = useAsk(getShopStop, { params: { shop, id } }, { fresh: 10, every: 60 });
  if (!stop.data)
    return (
      <Pane title="A stopped batch" home={paths.roast}>
        <Loaded of={stop} needs="This page">
          {() => null}
        </Loaded>
      </Pane>
    );
  return <Stopped stop={stop.data} />;
}

function Stopped({ stop: s }: { readonly stop: Stop }) {
  const { shop, work } = useShop();
  const { c } = useLook();
  const scale = useScale();
  const isPhone = useShape() === "phone";
  const { busy, wrong, run } = usePersonPress();
  const again = () =>
    run(
      async () => {
        await ask(reopenBatch, { params: { shop, id: s.id } });
        await Promise.all([renewWork(), renew(getShopStop)]);
        say("It is on sale again. Whoever was told keeps the choice.");
      },
      (error) =>
        error.code === "forbidden" ? "Only we can open what nobody should drink. Please call us." : null,
    );
  const isOver = s.reopenedAt !== null;
  const facts = [
    { n: s.newBags, says: "take a new bag" },
    { n: s.refunds, says: "take the money" },
    { n: s.undecided, says: s.undecided === 1 ? "has not answered" : "have not answered" },
  ];
  return (
    <Pane
      home={paths.roast}
      title={`${w.shortCoffee(s.coffee)} from ${w.monthDay(s.roastedOn)}`}
      long
      gap={16}
      footer={
        isOver || s.kind === "safety" ? undefined : (
          <Button
            kind="soft"
            large
            busy={busy}
            onPress={() =>
              askUser({
                title: "Is it fine after all?",
                text: "It goes on sale again. Whoever was told can still take a new bag or the money.",
                buttons: [
                  { name: "Not now", kind: "cancel" },
                  { name: "Yes, sell it again", run: again },
                ],
              })
            }
          >
            It is fine after all
          </Button>
        )
      }
      aside={<Steps stop={s} />}
    >
      <Box row wrap gap={8}>
        <Badge shade={isOver ? "green" : "red"} icon={isOver ? "check" : "warning"}>
          {isOver
            ? "On sale again"
            : `Stopped ${w.dayAt(s.stoppedAt, work.timeZone) === work.today ? `at ${w.time(s.stoppedAt, work.timeZone)}` : w.dayAndTime(s.stoppedAt, work.timeZone, work.today)}`}
        </Badge>
      </Box>
      <Wrong>{wrong}</Wrong>
      {s.kind === "safety" && !isOver ? (
        <Hint icon="warning" shade="red">
          Nobody should drink it. We call you today. Only we can open this coffee again, once we know what
          happened. The health department should hear of it, too, and we help with that.
        </Hint>
      ) : null}
      {s.message === null ? (
        <Hint icon="phone" shade="amber">
          Nobody has read anything yet. We call you first, and then we write to them.
        </Hint>
      ) : null}
      {s.people === 0 ? (
        <T tone="soft">{s.cafes.length > 0 ? "Only cafés have it." : "Nobody has bought it here."}</T>
      ) : (
        <>
          <Card gap={12}>
            <Box row at="end" gap={10}>
              <Num size={isPhone ? 60 : 120 * scale}>{String(s.read)}</Num>
              <T
                w={600}
                style={{ fontSize: 20, lineHeight: 26, paddingBottom: 8, flexShrink: 1 }}
              >{`of ${s.people} ${s.people === 1 ? "has" : "have"} read it`}</T>
            </Box>
            <PartsBar
              parts={[
                { key: "read", part: s.read, color: c.blue },
                { key: "not", part: Math.max(0, s.people - s.read), color: c.fill },
              ]}
            />
          </Card>
          {isPhone ? (
            <Rows>
              {facts.map((f) => (
                <Row key={f.says} title={w.sentence(f.says)} end={String(f.n)} />
              ))}
            </Rows>
          ) : (
            <Box row gap={12}>
              {facts.map((f) => (
                <Box key={f.says} flex px={18} py={14} round={24} bg={c.card}>
                  <Num size={50}>{String(f.n)}</Num>
                  <T tone="soft">{f.says}</T>
                </Box>
              ))}
            </Box>
          )}
        </>
      )}
      {s.undecided > 0 && s.chooseBy ? (
        <T k="small" tone="soft">{`Without an answer the money goes back on ${w.monthDay(s.chooseBy)}.`}</T>
      ) : null}
    </Pane>
  );
}

function Steps({ stop: s }: { readonly stop: Stop }) {
  const { shop, work } = useShop();
  const { busy, wrong, run } = usePress();
  const [note, setNote] = useTyped(`stopped/${s.id}`, "");
  const [writes, setWrites] = useState(note !== "");
  // A sign on the door does not wait for our email.
  const text = s.message ?? (s.reason ? w.stopDraft(s.reason, w.shortShop(work.name)) : "");
  const tick = (step: Step, done: boolean, says?: string) =>
    run(async () => {
      await ask(tickStopStep, {
        params: { shop, id: s.id, step },
        body: { done, ...(says ? { note: says } : {}) },
      });
      if (says) setNote("");
      setWrites(false);
      // The Today page names it until the bags are off the shelf.
      await Promise.all([renew(getShopStop), renewWork()]);
    });
  const help: Partial<Record<Step, { readonly name: string; readonly run: () => void }>> = {
    own_website: {
      name: "Copy",
      run: () => {
        void Clipboard.setStringAsync(w.stopSays(s.kind, text).join("\n\n")).then(() =>
          say("The text is copied."),
        );
      },
    },
    counter_sign: {
      name: "Print",
      run: () =>
        void printSign({ shop: work.name, coffee: s.coffee, roastedOn: s.roastedOn, kind: s.kind, text }),
    },
  };
  return (
    <>
      {s.boxes.length > 0 ? (
        <Rows
          title={s.boxes.length === 1 ? "A box with it is packed" : "Boxes with it are packed"}
          inset={62}
        >
          {s.boxes.map((b) => (
            <Row
              key={b.number}
              strong
              title={b.name}
              sub={w.packedBefore(b.why)}
              picture={<Tile icon="truck" shade="red" />}
              to={paths.box(b.number)}
            />
          ))}
        </Rows>
      ) : null}
      {s.cafes.length > 0 && s.reopenedAt === null ? (
        <Rows title="Call them first: they pour it all day" inset={62}>
          {s.cafes.map((x) => (
            <Row
              key={x.number}
              strong
              title={x.company}
              sub={x.phone ? w.phoneNumber(x.phone) : "We have no number of theirs"}
              picture={<Tile icon="cup" shade="red" />}
              to={paths.business(x.number)}
              hasWords
              {...(x.phone
                ? {
                    control: (
                      <Button
                        small
                        narrow
                        kind="soft"
                        onPress={() => void Linking.openURL(`tel:${x.phone?.replace(/[^\d+]/g, "")}`)}
                        label={`Call ${x.company}`}
                      >
                        Call
                      </Button>
                    ),
                  }
                : {})}
            />
          ))}
        </Rows>
      ) : null}
      <Rows title="Still to do" inset={62}>
        {s.steps.map((x) => (
          <Row
            key={x.step}
            strong
            title={NAMES[x.step].title}
            sub={
              x.done && x.at
                ? [
                    x.by ? w.sentence(w.byWhom(x.by)) : null,
                    w.dayAndTime(x.at, work.timeZone, work.today),
                    x.note,
                  ]
                    .filter(Boolean)
                    .join(", ")
                : NAMES[x.step].text
            }
            picture={<Tick on={x.done} size={34} />}
            ticked={x.done}
            off={busy}
            onPress={() =>
              x.step === "written_down" && !x.done ? setWrites(true) : void tick(x.step, !x.done)
            }
            {...(help[x.step] && !x.done
              ? {
                  hasWords: true,
                  control: (
                    <Button small narrow kind="soft" onPress={help[x.step]?.run ?? (() => undefined)}>
                      {help[x.step]?.name ?? ""}
                    </Button>
                  ),
                }
              : {})}
          />
        ))}
      </Rows>
      {writes ? (
        <Card gap={10}>
          <Fields>
            <Field
              name="What happened, in a few words"
              value={note}
              onChange={setNote}
              named
              tall={90}
              maxLength={1000}
              placeholder="The second batch ran two minutes too long. 4 lb went to the compost."
            />
          </Fields>
          <Button
            small
            busy={busy}
            off={note.trim().length < 3}
            onPress={() => void tick("written_down", true, note.trim())}
          >
            Save it
          </Button>
        </Card>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <Hint icon="lock">The screens at the counter do not let anybody hand over one of these bags.</Hint>
    </>
  );
}

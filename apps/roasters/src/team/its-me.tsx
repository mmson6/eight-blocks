import { askItsMe, askItsMeByEmail, didTheySayYes, typeItsMe, whoIsOnShift } from "@eightblocks/contracts";
import { ITS_ME_ASKS, ITS_ME_MINUTES } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { Sheet } from "@eightblocks/phone/kit/sheet";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import { Digits, LENGTH } from "@eightblocks/phone/signin/code-page";
import * as w from "@eightblocks/words";
import { useEffect, useRef, useState } from "react";
import type { TextInputInstance } from "react-native";
import { Face } from "../kit/face";
import { NoticePicture } from "../kit/notice-picture";
import { Tile } from "../kit/parts";
import { paths } from "../paths";
import { askPulse } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";

interface Person {
  readonly id: string;
  readonly name: string;
}
interface Asked {
  readonly id: string;
  readonly person: Person;
}
type How = "phone" | "email";
const LOOK_EVERY = 2;

/**
 * "It is me" (12.17): for ten minutes this tablet shows what one person may see. Nobody types a password on it. They say yes on their own phone,
 * or type six numbers from their email.
 */
export function ItsMeSheet() {
  const { shop } = useShop();
  const tablet = useTablet();
  const back = useBack(paths.today);
  const of = useAsk(whoIsOnShift, { params: { shop } }, { fresh: 60 });
  const [asked, setAsked] = useState<Asked | null>(null);
  const [how, setHow] = useState<How>("phone");
  const [said, setSaid] = useState<string | null>(null);
  const { busy, wrong, run, clear } = usePress();
  const what = tablet?.kind === "phone" ? "phone" : byOs("iPad", "tablet");

  const askThem = (person: Person) => {
    setSaid(null);
    void run(
      async () => {
        const { id } = await ask(askItsMe, { params: { shop }, body: { person: person.id } });
        setHow("phone");
        setAsked({ id, person });
      },
      (error) =>
        error.code === "too_often"
          ? `${w.sentence(w.times(ITS_ME_ASKS))} is enough for now. Ask again in ${w.minutesLong(ITS_ME_MINUTES)}.`
          : null,
    );
  };
  const sendCode = () =>
    void run(async () => {
      if (!asked) return;
      await ask(askItsMeByEmail, { params: { shop, id: asked.id } });
      setHow("email");
    });
  const isIn = async () => {
    await askPulse(shop);
    feel.done();
    back();
  };
  const again = (why: string) => {
    clear();
    setAsked(null);
    setSaid(why);
  };
  useTheirWord(asked, (word) => {
    if (word === "yes") void isIn();
    else again(word === "no" ? `${asked?.person.name} said no.` : `${asked?.person.name} did not answer.`);
  });

  const others = (of.data ?? []).filter((p) => p.id !== asked?.person.id);
  if (!asked)
    return (
      <Sheet title="Who are you?">
        <T k="body" tone="soft">
          {`We ask on your own phone. Then this ${what} shows what you can see, for ${w.minutesLong(ITS_ME_MINUTES)}.`}
        </T>
        {said ? <Wrong>{said}</Wrong> : null}
        <Loaded of={of} needs="The team">
          {(people) => (
            <Rows inset={74}>
              {people.map((p, i) => (
                <Row
                  key={p.id}
                  strong
                  title={p.name}
                  picture={<Face name={p.name} at={i} />}
                  busy={busy}
                  onPress={() => askThem(p)}
                />
              ))}
            </Rows>
          )}
        </Loaded>
        <Wrong>{wrong}</Wrong>
      </Sheet>
    );
  if (how === "email")
    return (
      <Sheet title="Six numbers from your email">
        <T k="body" tone="soft">
          {`${asked.person.name}, they work for ${w.minutesLong(ITS_ME_MINUTES)}. Look on your phone or on your computer.`}
        </T>
        <CodeFromEmail key={asked.id} shop={shop} id={asked.id} onIn={isIn} onEnd={again} />
        <Button kind="plain" onPress={() => again("")}>
          Somebody else
        </Button>
      </Sheet>
    );
  return (
    <Sheet title={`Look at your phone, ${asked.person.name}.`}>
      <T k="body" tone="soft">
        {`Hold the notice there and say yes, or tap it to open the app. Then this ${what} shows what you can see, for ${w.minutesLong(ITS_ME_MINUTES)}.`}
      </T>
      <NoticePicture
        title="Is it you, at the counter?"
        text={`The ${what} will show numbers for ${w.minutesLong(ITS_ME_MINUTES)}.`}
        buttons={["Yes, it is me", "No"]}
      />
      <Wrong>{wrong}</Wrong>
      <Rows inset={62}>
        {others.slice(0, 3).map((p) => (
          <Row
            key={p.id}
            title={`${p.name} instead`}
            picture={<Face name={p.name} at={(of.data ?? []).indexOf(p)} size={34} />}
            busy={busy}
            onPress={() => askThem(p)}
          />
        ))}
        <Row
          title="My phone is not here"
          sub="Six numbers by email instead"
          picture={<Tile icon="mail" />}
          busy={busy}
          onPress={sendCode}
        />
      </Rows>
    </Sheet>
  );
}

/** Calls `heard` once, when they have said something on their phone, or when it is too late for it. */
function useTheirWord(asked: Asked | null, heard: (word: "yes" | "no" | "too_late") => void): void {
  const { shop } = useShop();
  const { data } = useAsk(
    didTheySayYes,
    { params: { shop, id: asked?.id ?? "" } },
    { when: asked !== null, every: LOOK_EVERY, fresh: 0 },
  );
  const hear = useRef(heard);
  hear.current = heard;
  const word = asked && data ? data.said : "nothing";
  useEffect(() => {
    if (word !== "nothing") hear.current(word);
  }, [word]);
}

function CodeFromEmail({
  shop,
  id,
  onIn,
  onEnd,
}: {
  readonly shop: string;
  readonly id: string;
  readonly onIn: () => Promise<void>;
  readonly onEnd: (why: string) => void;
}) {
  const [code, setCode] = useState("");
  const { busy, wrong, run, clear } = usePress();
  const box = useRef<TextInputInstance>(null);
  const type = async (text: string) => {
    if (busy) return;
    const digits = text.replace(/\D/g, "").slice(0, LENGTH);
    setCode(digits);
    clear();
    if (digits.length < LENGTH) return;
    let isOver = false;
    const isRight = await run(
      () => ask(typeItsMe, { params: { shop, id }, body: { code: digits } }),
      (error) => {
        isOver = error.code === "code_ended";
        return error.code === "code_wrong" ? "That code is not right. Look for the newest email." : null;
      },
    );
    if (isRight) return onIn();
    if (isOver) return onEnd("That code no longer works. Begin once more.");
    box.current?.focus();
  };
  return (
    <Box gap={14}>
      <Digits code={code} isWrong={wrong !== null} box={box} busy={busy} onType={(text) => void type(text)} />
      <Wrong>{wrong}</Wrong>
    </Box>
  );
}

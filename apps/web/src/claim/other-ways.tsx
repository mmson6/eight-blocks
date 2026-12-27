"use client";

import {
  type ApiError,
  claimForPerson,
  type InputOf,
  lookForWord,
  pathOf,
  sendClaimPaper,
} from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Choices,
  Field,
  Grid,
  Muted,
  Note,
  P,
  Select,
  Stack,
  ToolTitle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { Paper, type SentPaper } from "../browser/paper";
import { Wrong } from "../browser/use-call";
import { paths } from "../paths";
import type { ClaimPage } from "../server/claim";
import { claimWords, useClaim } from "./use-claim";

type Way = "word" | "instagram" | "visit" | "license";
const PRESS: Readonly<Record<Way, string>> = {
  word: "I put the word there",
  instagram: "I sent the message",
  visit: "Come by then",
  license: "Send the license",
};
/** Our account. It stands in every place where we ask for a message (docs/PRODUCT.md, "Names"). */
const OUR_INSTAGRAM = "@eightblocks.market";

const words = (error: ApiError): string | null => {
  if (error.details.why === "not_there")
    return "We do not see it yet. Some websites need a few minutes until a change shows. Then press again.";
  if (error.details.why === "no_answer")
    return "Their website did not answer. Look if it opens for you, then press again.";
  return claimWords(error);
};

/** For when the email is old and the phone sits in the back room (Web 6.17). */
export function OtherWays({
  claim: c,
  first,
  city,
  visits,
}: {
  readonly claim: ClaimPage;
  readonly first: Way | null;
  /** "Chicagoland" */
  readonly city: string;
  /** Moments at which one of us can come by. */
  readonly visits: readonly string[];
}) {
  const { listing, ways, mine } = c;
  const id = mine?.id ?? "";
  // After a no of the present owner only the license counts. And a photo that nobody can read is sent once more.
  const again = mine?.method === "license" && mine.step === "person_checks";
  const onlyLicense = again || mine?.needsLicense === true;
  const [way, setWay] = useState<Way>(
    onlyLicense ? "license" : (first ?? (ways.website ? "word" : "license")),
  );
  const [at, setAt] = useState(visits[0] ?? "");
  const [number, setNumber] = useState("");
  const [paper, setPaper] = useState<SentPaper | null>(null);
  const { busy, wrong, setWrong, run, follow } = useClaim(listing.slug);
  const today = w.dayAt(c.now, c.timeZone);
  const word = mine?.word ?? "";

  const person = (body: InputOf<typeof claimForPerson>["body"]) =>
    run(async () => follow(await askApi(claimForPerson, { params: { id }, body })), words);
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (way === "word") {
      return void run(async () => follow(await askApi(lookForWord, { params: { id } })), words);
    }
    if (way === "instagram") return void person({ method: "instagram" });
    if (way === "visit") return void person({ method: "in_person", at });
    if (number.trim().length < 2) return setWrong("Type the number that stands on the license.");
    if (!paper) return setWrong("Add a photo of the license, or the PDF.");
    void person({ method: "license", number: number.trim(), upload: paper.id });
  };

  const options = [
    ways.website && !onlyLicense
      ? {
          value: "word" as const,
          title: "Put one word on your website",
          detail: (
            <>
              Write <strong>{word}</strong> anywhere on <span className="t--break">{ways.website}</span>, even
              at the very bottom. We look right away. Then you can delete it.
            </>
          ),
        }
      : null,
    onlyLicense
      ? null
      : {
          value: "instagram" as const,
          title: "Write to us from your Instagram",
          detail: `Send “${word.replace(/\D/g, "")}” from ${ways.instagram ? `@${ways.instagram}` : "the account of the shop"} to ${OUR_INSTAGRAM}. A person checks it the same working day.`,
        },
    visits.length > 0 && !onlyLicense
      ? {
          value: "visit" as const,
          title: "We come by",
          detail: `For roasteries in ${city}. Pick a time, it takes ten minutes, and we take photos if you like.`,
        }
      : null,
    {
      value: "license" as const,
      title: "Send your business license",
      detail: "The name and address have to match the page. A person checks it within one working day.",
    },
  ].filter((o) => o !== null);

  return (
    <form onSubmit={send} noValidate>
      <Stack gap={[24, 36]}>
        <Stack gap={8}>
          <Muted>{listing.name}</Muted>
          <ToolTitle>{onlyLicense ? "Send your license" : "Another way"}</ToolTitle>
          <P size={17}>
            {again
              ? "The new one takes the place of the one we have."
              : onlyLicense
                ? "Whoever has this page did not say yes. Now only the license settles whose it is, and one of us compares it."
                : "For when the email is old and the phone sits in the back room."}
          </P>
        </Stack>
        {options.length > 1 ? (
          <Choices
            name="way"
            legend="How"
            hideLegend
            value={way}
            onChange={(to) => {
              setWay(to);
              setWrong("");
            }}
            options={options}
          />
        ) : null}
        {way === "visit" ? (
          <Select
            label="When?"
            value={at}
            onChange={(e) => setAt(e.target.value)}
            options={visits.map((v) => ({ value: v, label: w.dayAndTime(v, c.timeZone, today) }))}
          />
        ) : null}
        {way === "license" ? (
          <Stack gap={16}>
            {c.owner && !onlyLicense ? (
              <Note kind="look" title="The present owner hears about it" live={false}>
                They have {w.numberWord(c.ownerDays)} days to answer. Nothing changes on the page until then.
              </Note>
            ) : null}
            <Grid cols={[1, 2]} gap={14}>
              <Field
                label="License number"
                value={number}
                maxLength={60}
                onChange={(e) => {
                  setNumber(e.target.value);
                  setWrong("");
                }}
              />
            </Grid>
            <Paper
              to={pathOf(sendClaimPaper, {})}
              label="Add the license"
              paper={paper}
              onChange={(p) => {
                setPaper(p);
                setWrong("");
              }}
            />
          </Stack>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <div className="row row--wrap" style={{ gap: 12 }}>
          <Button type="submit" full="phone" busy={busy}>
            {PRESS[way]}
          </Button>
          <ButtonLink look="second" full="phone" to={paths.claim(listing.slug)}>
            Back
          </ButtonLink>
        </div>
      </Stack>
    </form>
  );
}

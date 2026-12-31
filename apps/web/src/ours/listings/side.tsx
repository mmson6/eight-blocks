"use client";

import {
  addOurPhoto,
  noteContact,
  type OurListingPage,
  pathOf,
  putBackOurListing,
  removeOurListing,
  removeOurPhoto,
} from "@eightblocks/contracts";
import {
  Button,
  Facts,
  Field,
  IconButton,
  Muted,
  Panel,
  Segments,
  SmallTitle,
  Stack,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type ChangeEvent, useState } from "react";
import { askApi } from "../../browser/api";
import { sendPicture } from "../../browser/photos";
import { useCall, Wrong } from "../../browser/use-call";
import { AskWhy } from "../ask-why";

const SOURCE = {
  own: "We took it",
  permission: "They gave it to us",
  roastery_upload: "They put it here",
} as const;

/** Only what we took, what they gave us, or what they put here themselves. Never one from their website. */
export function ListingPhotos({ page: p }: { readonly page: OurListingPage }) {
  const router = useRouter();
  const [source, setSource] = useState<"own" | "permission">("own");
  const [note, setNote] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const params = { slug: p.slug };
  const add = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (source === "permission" && !note.trim()) return setWrong("Who said yes, and when?");
    void run(
      async () => {
        await sendPicture(
          pathOf(addOurPhoto, { params, query: { source, ...(note.trim() ? { note: note.trim() } : {}) } }),
          file,
        );
        setNote("");
        router.refresh();
      },
      (error) => (error.code === "invalid_request" ? "We cannot read this file. Send a JPG or PNG." : null),
    );
  };
  return (
    <Panel>
      <Stack gap={12}>
        <SmallTitle as="h2">Photos</SmallTitle>
        {p.photos.map((photo, i) => (
          <figure key={photo.id} className="our-photo">
            <img src={photo.url} alt={`${p.facts.name}, ${i + 1}`} />
            <figcaption>
              <Text size={14}>
                {SOURCE[photo.source]}
                {photo.note ? `. ${photo.note}` : ""}
              </Text>
              {p.shop ? null : (
                <IconButton
                  icon="x"
                  label={`Take photo ${i + 1} away`}
                  onClick={() =>
                    void run(async () => {
                      await askApi(removeOurPhoto, { params: { ...params, id: photo.id } });
                      router.refresh();
                    })
                  }
                />
              )}
            </figcaption>
          </figure>
        ))}
        <Muted size={14}>
          Only photos that we took, that they gave us, or that they put here themselves. Never from their
          website.
        </Muted>
        {p.shop || p.status === "removed" ? null : (
          <>
            <Segments
              label="Where the photo comes from"
              value={source}
              onChange={setSource}
              options={[
                { value: "own", label: "We took it" },
                { value: "permission", label: "They gave it" },
              ]}
            />
            {source === "permission" ? (
              <Field
                label="Who said yes, and when"
                placeholder="Leo, by email, Apr 14"
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            ) : null}
            <label className="btn btn--second btn--small" aria-busy={busy || undefined}>
              {busy ? "Sending…" : "Add a photo"}
              <input type="file" accept="image/*" className="sr-only" onChange={add} />
            </label>
          </>
        )}
        <Wrong>{wrong}</Wrong>
      </Stack>
    </Panel>
  );
}

/** What we told them before, so nobody hears the same thing twice. */
export function ListingContacts({ page: p }: { readonly page: OurListingPage }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [how, setHow] = useState<"email" | "call" | "visit" | "instagram">("call");
  return (
    <Panel>
      <Stack gap={10}>
        <SmallTitle as="h2">What we told them</SmallTitle>
        {p.contacts.length === 0 ? (
          <Muted size={14}>Nothing yet.</Muted>
        ) : (
          <Facts
            rows={p.contacts.map((c) => [
              `${w.CONTACTED[c.how] ?? c.how}, ${w.monthDay(c.on, p.today)}`,
              `${c.note ?? "No note"}, ${c.by.split("@")[0]}`,
            ])}
          />
        )}
        {p.status === "removed" ? null : (
          <Button look="second" small onClick={() => setOpen(true)}>
            Note a call or a visit
          </Button>
        )}
      </Stack>
      {open ? (
        <AskWhy
          title="Note a call or a visit"
          text="It stands here and in the list of whom to call next."
          label="What they said"
          help="One line. Only we see it."
          button="Note it"
          onClose={() => setOpen(false)}
          send={async (note) => {
            await askApi(noteContact, { params: { slug: p.slug }, body: { how, on: p.today, note } });
            router.refresh();
          }}
        >
          <Segments
            label="What it was"
            value={how}
            onChange={setHow}
            options={(["call", "visit", "email", "instagram"] as const).map((value) => ({
              value,
              label: w.CONTACTED[value] ?? value,
            }))}
          />
        </AskWhy>
      ) : null}
    </Panel>
  );
}

/** "Remove this listing", and the way back. */
export function TakeDown({ page: p }: { readonly page: OurListingPage }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const asked = p.reports.find((r) => r.kind === "remove_my_page" && r.email)?.email ?? "";
  const [tell, setTell] = useState(asked);
  const params = { slug: p.slug };
  if (p.shop) return null;
  const isDown = p.status === "removed";
  return (
    <div>
      <Button look={isDown ? "second" : "danger"} onClick={() => setOpen(true)}>
        {isDown ? "Put it back" : "Remove this listing"}
      </Button>
      {open ? (
        <AskWhy
          title={isDown ? "Put it back" : `Remove ${p.facts.name}`}
          text={
            isDown
              ? "It comes back as a draft. When you have compared it with their website, everybody sees it again."
              : "The page is gone at once. The name stays on a list that only we see, so nobody adds it again by mistake."
          }
          button={isDown ? "Put it back" : "Remove it"}
          danger={!isDown}
          onClose={() => setOpen(false)}
          check={() => (tell.trim() && !tell.includes("@") ? "Whom do we tell? An email has an @." : null)}
          send={async (because) => {
            if (isDown) await askApi(putBackOurListing, { params, body: { because } });
            else {
              await askApi(removeOurListing, {
                params,
                body: { because, ...(tell.trim() ? { tell: tell.trim() } : {}) },
              });
            }
            router.refresh();
          }}
          says={(error) =>
            error.details.why === "claim_waits"
              ? "Somebody says that it is theirs. Decide that first."
              : error.code === "changed_meanwhile"
                ? "It was changed a moment ago. Load the page again."
                : null
          }
        >
          {isDown ? null : (
            <Field
              label="Whom do we tell"
              type="email"
              optional
              help="They get one email that says the page is gone."
              value={tell}
              onChange={(e) => setTell(e.target.value)}
            />
          )}
        </AskWhy>
      ) : null}
    </div>
  );
}

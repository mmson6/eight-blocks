"use client";

import {
  lookAgain,
  type Order,
  pathOf,
  type Report,
  reportProblem,
  sendPhoto,
  turnedUp,
} from "@eightblocks/contracts";
import { Button, Muted, Stack, TextArea } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { Photos, type SentPhoto } from "../browser/photos";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** "It turned up" (Web 3.26). */
export function TurnedUp({ order: o, id }: { readonly order: Order; readonly id: string }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button
        look="second"
        full="phone"
        busy={busy}
        onClick={() =>
          run(async () => {
            await askApi(turnedUp, { params: { number: o.number, id } });
            router.push(paths.order(o.number));
            router.refresh();
          })
        }
      >
        It turned up
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

/** We cannot decide it without a picture. It goes on where it stopped. */
export function PhotoForReport({ order: o, report: r }: { readonly order: Order; readonly report: Report }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [photos, setPhotos] = useState<readonly SentPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  return (
    <Stack gap={16}>
      <Photos
        to={pathOf(sendPhoto, { params: { number: o.number } })}
        label="Add a photo"
        help="The label with the roast date is the most useful one."
        photos={photos}
        onChange={setPhotos}
        onBusy={setUploading}
      />
      <Wrong>{wrong}</Wrong>
      <div>
        <Button
          full="phone"
          disabled={photos.length === 0}
          busy={busy || uploading}
          onClick={() =>
            run(async (key) => {
              await askApi(
                reportProblem,
                {
                  params: { number: o.number },
                  body: {
                    kind: r.kind,
                    item: r.itemId,
                    bags: r.bags,
                    wants: r.wants === "refund" ? "refund" : "new_bag",
                    note: r.note,
                    photos: photos.map((p) => p.id),
                    answers: r.answers,
                  },
                },
                { key },
              );
              router.refresh();
            })
          }
        >
          Send
        </Button>
      </div>
    </Stack>
  );
}

/** "Ask us to look again" (Web 3.16). Once: the second answer is final. */
export function LookAgain({ order: o, id }: { readonly order: Order; readonly id: string }) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<readonly SentPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  return (
    <Stack gap={24}>
      <TextArea
        label="Why should we change it?"
        name="note"
        rows={4}
        maxLength={2000}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Photos
        to={pathOf(sendPhoto, { params: { number: o.number } })}
        label="A photo helps"
        photos={photos}
        onChange={setPhotos}
        onBusy={setUploading}
      />
      <Stack gap={12}>
        <Wrong>{wrong}</Wrong>
        <div>
          <Button
            full="phone"
            busy={busy || uploading}
            onClick={() => {
              if (note.trim().length < 3)
                return setWrong("Please write what we should know. One sentence is enough.");
              void run(
                async () => {
                  await askApi(lookAgain, {
                    params: { number: o.number, id },
                    body: { note: note.trim(), photos: photos.map((p) => p.id) },
                  });
                  router.push(paths.order(o.number, `report/${id}`));
                  router.refresh();
                },
                (error) =>
                  error.details.why === "told_again"
                    ? "You have told us the same once more, and a person reads that one now."
                    : null,
              );
            }}
          >
            Send
          </Button>
        </div>
        <Muted as="p">Everything you told us before is with it already.</Muted>
      </Stack>
    </Stack>
  );
}

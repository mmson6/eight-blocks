"use client";

import { disagreeWithProblem, pathOf, sendShopPhoto } from "@eightblocks/contracts";
import { DISAGREE_DAYS } from "@eightblocks/core/live";
import { Button, Stack, TextArea } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { Photos, type SentPhoto } from "../browser/photos";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

export function DisagreeForm({ shop, id }: { readonly shop: string; readonly id: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<readonly SentPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const send = () => {
    if (note.trim().length < 3) return setWrong("Tell us what happened, in a sentence or two.");
    void run(
      async () => {
        await askApi(disagreeWithProblem, {
          params: { shop, id },
          body: { note: note.trim(), photos: photos.map((p) => p.id) },
        });
        router.push(paths.shop(shop, `problems/${id}`));
      },
      (error) =>
        error.code === "too_late" ? `The ${DISAGREE_DAYS} days for this are over. Please write to us.` : null,
    );
  };
  return (
    <Stack gap={24}>
      <TextArea
        label="What happened?"
        placeholder="The order says whole bean. We packed whole bean."
        maxLength={2000}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setWrong("");
        }}
      />
      <Photos
        to={pathOf(sendShopPhoto, { params: { shop } })}
        label="A photo helps"
        photos={photos}
        onChange={setPhotos}
        onBusy={setUploading}
      />
      <Wrong>{wrong}</Wrong>
      <div>
        <Button full="phone" busy={busy || uploading} onClick={send}>
          Send
        </Button>
      </div>
    </Stack>
  );
}

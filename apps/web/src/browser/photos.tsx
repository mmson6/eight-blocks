"use client";

import { ApiError } from "@eightblocks/contracts";
import { LARGEST_FILE_MB } from "@eightblocks/core/live";
import { Icon, Muted, Stack, Text } from "@eightblocks/ui";
import { useId, useState } from "react";
import { wentWrong } from "./api";

export interface SentPhoto {
  readonly id: string;
  readonly url: string;
}
const MOST = 6;
/** Longer sides are made smaller before they leave the phone, so nobody waits for ten megabytes. */
const LONGEST = 2200;

async function smaller(file: File): Promise<Blob> {
  if (file.size < 1_500_000) return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const share = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * share);
    canvas.height = Math.round(picture.height * share);
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const made = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.86));
    return made ?? file;
  } catch {
    return file;
  }
}

/** One picture to an address of our API. The file itself is the body. */
export async function sendPicture(to: string, file: File): Promise<SentPhoto> {
  const body = await smaller(file);
  const answer = await fetch(to, {
    method: "POST",
    headers: { "content-type": body.type || "image/jpeg" },
    body,
  }).catch(() => null);
  if (!answer) throw new ApiError("no_answer", 0, {});
  const said = (await answer.json().catch(() => ({}))) as SentPhoto & { error?: { code?: string } };
  if (!answer.ok)
    throw new ApiError((said.error?.code ?? "went_wrong") as "invalid_request", answer.status, {});
  return said;
}

/** "Add a photo". Each one goes up at once, so "Send" is quick at the end (docs/WORDS.md, part 6). */
export function Photos({
  to,
  label,
  help,
  photos,
  onChange,
  onBusy,
}: {
  /** Where a picture goes, `pathOf(sendPhoto, …)`. */
  readonly to: string;
  readonly label: string;
  readonly help?: string;
  readonly photos: readonly SentPhoto[];
  readonly onChange: (photos: readonly SentPhoto[]) => void;
  readonly onBusy?: (busy: boolean) => void;
}) {
  const id = useId();
  const [sending, setSending] = useState(0);
  const [wrong, setWrong] = useState("");

  async function add(files: FileList | null) {
    const chosen = [...(files ?? [])].slice(0, MOST - photos.length);
    if (chosen.length === 0) return;
    setWrong("");
    setSending(chosen.length);
    onBusy?.(true);
    let all = photos;
    for (const file of chosen) {
      try {
        all = [...all, await sendPicture(to, file)];
        onChange(all);
      } catch (error) {
        setWrong(
          error instanceof ApiError && error.code === "invalid_request"
            ? `We cannot read this file. Please send a photo, JPG or PNG, up to ${LARGEST_FILE_MB} MB.`
            : wentWrong(error),
        );
      }
      setSending((n) => n - 1);
    }
    onBusy?.(false);
  }

  return (
    <Stack gap={8}>
      <Text strong size={15} as="p" id={`${id}-label`}>
        {label}
      </Text>
      {help ? <Muted as="p">{help}</Muted> : null}
      <div className="photos">
        {photos.map((p, i) => (
          <span key={p.id} className="photos__one">
            <img src={p.url} alt={`What you sent, ${i + 1}`} />
            <button
              type="button"
              className="icon-btn icon-btn--round"
              aria-label={`Take photo ${i + 1} away`}
              onClick={() => onChange(photos.filter((x) => x.id !== p.id))}
            >
              <Icon name="x" size={18} />
            </button>
          </span>
        ))}
        {photos.length < MOST ? (
          <label className="photos__add" aria-busy={sending > 0 || undefined}>
            <Icon name="cam" size={22} />
            <span>{sending > 0 ? "Sending…" : photos.length > 0 ? "Add another" : "Add a photo"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              aria-describedby={`${id}-label`}
              onChange={(e) => {
                void add(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        ) : null}
      </div>
      {wrong ? (
        <Text as="p" tone="error" role="alert">
          {wrong}
        </Text>
      ) : null}
    </Stack>
  );
}

/** One picture in a form, as wide as a field. */
export function PictureButton({
  to,
  label,
  optional,
  photo,
  onSent,
}: {
  readonly to: string;
  readonly label: string;
  readonly optional?: boolean;
  readonly photo: SentPhoto | null;
  readonly onSent: (photo: SentPhoto) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  const id = useId();
  async function send(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setWrong("");
    try {
      onSent(await sendPicture(to, file));
    } catch (error) {
      setWrong(
        error instanceof ApiError && error.code === "invalid_request"
          ? `We cannot read this file. Please send a photo, JPG or PNG, up to ${LARGEST_FILE_MB} MB.`
          : wentWrong(error),
      );
    }
    setBusy(false);
  }
  return (
    <div className="field">
      <span className="field__label" id={id}>
        {label}
        {optional ? <small> optional</small> : null}
      </span>
      <label className="picture-field" aria-busy={busy || undefined}>
        {photo ? <img src={photo.url} alt="" /> : <Icon name="cam" size={20} />}
        <span>{busy ? "Sending…" : photo ? "Another one" : "Choose one"}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-labelledby={id}
          onChange={(e) => {
            void send(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {wrong ? (
        <span className="field__wrong" role="alert">
          {wrong}
        </span>
      ) : null}
    </div>
  );
}

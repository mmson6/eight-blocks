"use client";

import { ApiError } from "@eightblocks/contracts";
import { LARGEST_FILE_MB } from "@eightblocks/core/live";
import { Icon, Muted, Row, Text } from "@eightblocks/ui";
import { useState } from "react";
import { wentWrong } from "./api";
import { sendFile } from "./files";
import { sendPicture } from "./photos";

export interface SentPaper {
  readonly id: string;
  readonly name: string;
}

/** A paper from the state: a photo of it, or the PDF. It goes up at once and only we can open it. */
export function Paper({
  to,
  label,
  paper,
  onChange,
  note = "A photo or a PDF. Only we see it.",
  busy = "Sending…",
  main,
}: {
  /** Where the file goes, `pathOf(sendShopPaper, …)`. */
  readonly to: string;
  readonly label: string;
  readonly paper: SentPaper | null;
  readonly onChange: (paper: SentPaper | null) => void;
  /** What it may be, and who sees it. */
  readonly note?: string;
  readonly busy?: string;
  /** The one thing a page is there for. */
  readonly main?: boolean;
}) {
  const [sending, setSending] = useState(false);
  const [wrong, setWrong] = useState("");
  async function send(file: File | undefined) {
    if (!file) return;
    setWrong("");
    setSending(true);
    try {
      const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      if (pdf && file.size > 10_000_000) throw new ApiError("invalid_request", 400, {});
      const { id } = pdf
        ? await sendFile<{ readonly id: string }>(to, file, "application/pdf")
        : await sendPicture(to, file);
      onChange({ id, name: file.name });
    } catch (error) {
      setWrong(
        error instanceof ApiError && error.code === "invalid_request"
          ? `We cannot read this file. Please send a photo, JPG or PNG, or a PDF, up to ${LARGEST_FILE_MB} MB.`
          : wentWrong(error),
      );
    }
    setSending(false);
  }
  return (
    <div className="stack" style={{ gap: 10 }}>
      {paper ? (
        <div role="status">
          <Row gap={10}>
            <Icon name="check" size={20} />
            <Text strong size={15} className="t--break">
              {paper.name}
            </Text>
          </Row>
        </div>
      ) : null}
      <label
        className={main ? "btn" : "btn btn--second btn--small"}
        style={{ alignSelf: "flex-start" }}
        aria-busy={sending || undefined}
      >
        <Icon name="cam" size={18} />
        {sending ? busy : paper ? "Choose another file" : label}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,application/pdf"
          className="sr-only"
          onChange={(e) => {
            void send(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {wrong ? (
        <Text as="p" tone="error" role="alert">
          {wrong}
        </Text>
      ) : (
        <Muted size={14}>{note}</Muted>
      )}
    </div>
  );
}

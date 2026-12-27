import { createHmac, timingSafeEqual } from "node:crypto";
import { HelperSilent, type Letter, type LetterBox, type MailNews, NotSigned } from "@eightblocks/core";

export interface ResendLettersSettings {
  readonly key: string;
  /** "whsec_…", from the page of the webhook. While one is changed for another, both with a space between. */
  readonly webhook: string;
}

/** Older than this, a message is somebody else's copy of it. */
const MOST_SECONDS = 5 * 60;

interface MailEvent {
  readonly type: string;
  readonly data?: {
    readonly email_id?: string;
    readonly bounce?: { readonly type?: string };
    readonly to?: readonly string[];
    readonly received_for?: readonly string[];
  };
}
interface ReceivedEmail {
  readonly from?: string;
  readonly headers?: Readonly<Record<string, string>> | null;
  readonly attachments?: readonly {
    readonly id: string;
    readonly filename?: string | null;
    readonly content_type?: string | null;
    readonly content_disposition?: string | null;
    readonly size?: number;
  }[];
}

/**
 * Mail that comes in through Resend (https://resend.com/docs/dashboard/receiving/introduction). Its message holds no text and
 * no papers, only which letter came. It is signed the way of Svix (https://docs.svix.com/receiving/verifying-payloads/how-manual).
 */
export function makeResendLetters(
  { key, webhook }: ResendLettersSettings,
  now: () => Date = () => new Date(),
): LetterBox {
  const secrets = webhook
    .split(/\s+/)
    .filter(Boolean)
    .map((s) => Buffer.from(s.replace(/^whsec_/, ""), "base64"));

  /** Null: they do not know it any more. */
  async function ask<T>(path: string): Promise<T | null> {
    let response: Response;
    try {
      response = await fetch(`https://api.resend.com${path}`, {
        signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Bearer ${key}` },
      });
    } catch (error) {
      throw new HelperSilent("Resend", { cause: error });
    }
    if (response.status === 404) return null;
    if (response.status === 429 || response.status >= 500) throw new HelperSilent("Resend");
    if (!response.ok) throw new Error(`Resend does not open a letter: ${response.status}`);
    return (await response.json()) as T;
  }

  return {
    async readNews(body, { id, at, signature }) {
      const age = Math.abs(now().getTime() / 1000 - Number(at));
      const isFresh = /^\d+$/.test(at) && age <= MOST_SECONDS;
      const theirs = signature
        .split(" ")
        .filter((s) => s.startsWith("v1,"))
        .map((s) => Buffer.from(s.slice(3), "base64"));
      const isTheirs = secrets.some((secret) => {
        const wanted = createHmac("sha256", secret).update(`${id}.${at}.${body}`).digest();
        return theirs.some((got) => got.length === wanted.length && timingSafeEqual(got, wanted));
      });
      if (!isFresh || !isTheirs) throw new NotSigned("This did not come from Resend");
      return newsIn(JSON.parse(body) as MailEvent);
    },

    async open(letterId): Promise<Letter | null> {
      const letter = await ask<ReceivedEmail>(`/emails/receiving/${encodeURIComponent(letterId)}`);
      if (!letter) return null;
      const full = letter.headers?.from ?? letter.from ?? "";
      const address = addressIn(letter.from ?? full);
      return {
        address,
        from: nameIn(full) || address,
        papers: (letter.attachments ?? []).map((a) => ({
          id: a.id,
          name: a.filename ?? "",
          type: (a.content_type ?? "").split(";")[0]?.trim().toLowerCase() ?? "",
          size: a.size ?? 0,
          isInline: a.content_disposition === "inline",
        })),
      };
    },

    async paper(letterId, paperId, most) {
      const path = `/emails/receiving/${encodeURIComponent(letterId)}/attachments/${encodeURIComponent(paperId)}`;
      const paper = await ask<{ readonly download_url?: string; readonly size?: number }>(path);
      if (!paper?.download_url || (paper.size ?? 0) > most) return null;
      let response: Response;
      try {
        response = await fetch(paper.download_url, { signal: AbortSignal.timeout(30_000) });
      } catch (error) {
        throw new HelperSilent("Resend", { cause: error });
      }
      if (response.status >= 500) throw new HelperSilent("Resend");
      if (!response.ok) return null;
      const bytes = new Uint8Array(await response.arrayBuffer());
      return bytes.length > most ? null : bytes;
    },
  };
}

/** https://resend.com/docs/webhooks/event-types */
function newsIn({ type, data }: MailEvent): MailNews | null {
  if (!data?.email_id) return null;
  switch (type) {
    case "email.received": {
      // A hidden copy stands only in `received_for`.
      const to = [...(data.to ?? []), ...(data.received_for ?? [])];
      return { kind: "letter", id: data.email_id, to: [...new Set(to.map(addressIn))] };
    }
    case "email.bounced":
      // A full mailbox is no wrong address. They try again by themselves.
      return data.bounce?.type === "Temporary" ? null : { kind: "came_back", ref: data.email_id };
    case "email.suppressed":
      return { kind: "came_back", ref: data.email_id };
    case "email.complained":
      return { kind: "spam", ref: data.email_id };
    default:
      return null;
  }
}

/** Nobody has set it up. No letter comes, and no page shows an address. */
export const noLetters: LetterBox = {
  readNews: () => Promise.reject(new NotSigned("Nobody writes to us yet")),
  open: () => Promise.resolve(null),
  paper: () => Promise.resolve(null),
};

/** "orders@midwest.example" from "Midwest Green <orders@midwest.example>" */
const addressIn = (text: string): string => (/<([^<>]+)>\s*$/.exec(text)?.[1] ?? text).trim().toLowerCase();
const nameIn = (text: string): string =>
  text
    .replace(/<[^<>]*>\s*$/, "")
    .trim()
    .replace(/^"(.*)"$/, "$1")
    .trim();

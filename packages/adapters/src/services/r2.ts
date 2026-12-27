import { type FileStore, HelperSilent, PRIVATE } from "@eightblocks/core";
import { AwsClient } from "aws4fetch";

export interface R2Settings {
  readonly accountId: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  /** Everybody may open these, at `publicUrl`. */
  readonly publicBucket: string;
  readonly publicUrl: string;
  /** Opens only with a link that we sign. */
  readonly privateBucket: string;
}

const HOUR = 3600;

/** Pictures and papers at Cloudflare R2, which speaks the language of Amazon S3. */
export function makeR2Files(settings: R2Settings): FileStore {
  const client = new AwsClient({
    accessKeyId: settings.accessKeyId,
    secretAccessKey: settings.secretAccessKey,
    service: "s3",
    region: "auto",
  });
  const at = (key: string): string => {
    const bucket = key.startsWith(PRIVATE) ? settings.privateBucket : settings.publicBucket;
    return `https://${settings.accountId}.r2.cloudflarestorage.com/${bucket}/${key}`;
  };
  async function ask(url: string, init: RequestInit): Promise<Response> {
    let answer: Response;
    try {
      answer = await client.fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
    } catch (error) {
      throw new HelperSilent("R2", { cause: error });
    }
    if (!answer.ok && answer.status !== 404) throw new HelperSilent("R2");
    return answer;
  }
  return {
    async put({ key, bytes, type }) {
      await ask(at(key), {
        method: "PUT",
        body: bytes as unknown as NonNullable<RequestInit["body"]>,
        headers: {
          "content-type": type,
          // A key is never used twice, so a browser may keep what it has.
          "cache-control": key.startsWith(PRIVATE)
            ? "private, max-age=3600"
            : "public, max-age=31536000, immutable",
        },
      });
    },
    async link(key) {
      if (!key.startsWith(PRIVATE)) return `${settings.publicUrl}/${key}`;
      const url = new URL(at(key));
      url.searchParams.set("X-Amz-Expires", String(HOUR));
      const signed = await client.sign(url.toString(), { aws: { signQuery: true } });
      return signed.url;
    },
    async get(key) {
      const answer = await ask(at(key), { method: "GET" });
      return answer.ok ? new Uint8Array(await answer.arrayBuffer()) : null;
    },
    async remove(keys) {
      for (const key of keys) await ask(at(key), { method: "DELETE" });
    },
  };
}

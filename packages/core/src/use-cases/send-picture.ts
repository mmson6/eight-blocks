import { type FileStore, type Pictures, PRIVATE } from "../ports/files";
import type { Secrets } from "../ports/secrets";
import type { UnitOfWork } from "../ports/unit-of-work";
import type { Clock } from "../shared/clock";
import { LARGEST_FILE_MB } from "../shared/limits";
import { Refused } from "../shared/refused";
import { SYSTEM, type Who } from "../shared/who";
import type { Tx, UploadKind } from "./tx";

export interface PictureDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
  readonly files: FileStore;
  readonly pictures: Pictures;
}

/** docs/JOBS_AND_MESSAGES.md, part 6: 10 MB each. */
export const LARGEST_FILE = LARGEST_FILE_MB * 1024 * 1024;

/** A paper as it came, if it is a PDF, or a clean picture of it. Null: neither. */
export async function openPaper(
  pictures: Pictures,
  bytes: Uint8Array,
): Promise<{ readonly bytes: Uint8Array; readonly type: "image/jpeg" | "application/pdf" } | null> {
  if (bytes.length === 0 || bytes.length > LARGEST_FILE) return null;
  const isPdf = new TextDecoder("latin1").decode(bytes.subarray(0, 5)) === "%PDF-";
  if (isPdf) return { bytes, type: "application/pdf" };
  const picture = await pictures.clean(bytes);
  return picture && { bytes: picture.bytes, type: picture.type };
}

const PLACE: Readonly<Record<UploadKind, string>> = {
  problem: `${PRIVATE}problems`,
  evidence: `${PRIVATE}problems`,
  license: `${PRIVATE}licenses`,
  receipt: `${PRIVATE}receipts`,
  certificate: `${PRIVATE}certificates`,
  coffee: "coffees",
  shop: "shops",
};

/**
 * One picture, before the form that needs it is sent. It is opened and written anew, so nothing else can hide in the
 * file, and the place where it was taken is gone.
 */
export const makeSendPicture =
  ({ unit, clock, secrets, files, pictures }: PictureDeps) =>
  async (
    who: Who,
    kind: UploadKind,
    bytes: Uint8Array,
    roasteryId: string | null = null,
  ): Promise<{ readonly id: string; readonly key: string; readonly url: string }> => {
    if (bytes.length === 0 || bytes.length > LARGEST_FILE)
      throw new Refused("invalid_request", { field: "photo" });
    const picture = await pictures.clean(bytes);
    if (!picture) throw new Refused("invalid_request", { field: "photo", why: "not_a_picture" });
    const key = `${PLACE[kind]}/${nameFrom(secrets)}.jpg`;
    await files.put({ key, bytes: picture.bytes, type: picture.type });
    const { id } = await unit.run(who, (tx) => tx.uploads.add({ key, kind, roasteryId, at: clock.now() }));
    return { id, key, url: await files.link(key) };
  };

/** A paper: a photo of it, or the PDF as it came from the town. A PDF is only ever sent as a file to save. */
export const makeSendPaper =
  (deps: PictureDeps) =>
  async (
    who: Who,
    kind: "license" | "receipt" | "certificate",
    bytes: Uint8Array,
    roasteryId: string | null = null,
  ): Promise<{ readonly id: string; readonly key: string; readonly url: string }> => {
    const isPdf = new TextDecoder("latin1").decode(bytes.subarray(0, 5)) === "%PDF-";
    if (!isPdf) return makeSendPicture(deps)(who, kind, bytes, roasteryId);
    if (bytes.length > LARGEST_FILE) throw new Refused("invalid_request", { field: "photo" });
    const { unit, clock, secrets, files } = deps;
    const key = `${PLACE[kind]}/${nameFrom(secrets)}.pdf`;
    await files.put({ key, bytes, type: "application/pdf" });
    const { id } = await unit.run(who, (tx) => tx.uploads.add({ key, kind, roasteryId, at: clock.now() }));
    return { id, key, url: await files.link(key) };
  };

/** Where a new file goes, under a name that nobody can guess. */
export const placeFor = (
  kind: UploadKind,
  secrets: Secrets,
  type: "image/jpeg" | "application/pdf",
): string => `${PLACE[kind]}/${nameFrom(secrets)}.${type === "application/pdf" ? "pdf" : "jpg"}`;

const nameFrom = (secrets: Secrets): string =>
  secrets
    .token()
    .replace(/[^A-Za-z0-9]/g, "")
    .toLowerCase()
    .slice(0, 28);

/** Pictures that no form ever named. After two days nobody will. */
const UNUSED_HOURS = 48;

export const makeTidyUploads =
  ({ unit, clock, files }: Pick<PictureDeps, "unit" | "clock" | "files">) =>
  async (): Promise<number> => {
    const before = new Date(clock.now().getTime() - UNUSED_HOURS * 3_600_000);
    const keys = await unit.run(SYSTEM, (tx) => tx.uploads.unused(before));
    if (keys.length === 0) return 0;
    await files.remove(keys);
    await unit.run(SYSTEM, (tx) => tx.uploads.forget(keys));
    return keys.length;
  };

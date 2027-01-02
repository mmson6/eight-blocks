import { createHash } from "node:crypto";
import http2 from "node:http2";
import { HelperSilent, type WalletCard, type WalletCards, type WalletLine } from "@eightblocks/core";
import { type PackedFile, packed } from "./packed";
import { readCertificates, signatureBeside } from "./signed-list";
import { readKey } from "./signed-word";
import { bagPicture, iconOf, logoOf } from "./wallet-pictures";

// A card for Apple Wallet is a small pack of files: what stands on it, its pictures, a list with a print of each of them, and our signature beside
// that list (https://developer.apple.com/documentation/walletpasses/building-a-pass). A phone that has it asks us for a newer one by itself.

export interface AppleWallet {
  /** `pass.market.eightblocks.pickup` */
  readonly passType: string;
  readonly teamId: string;
  /** Ours, and behind it the one of Apple that vouches for it. */
  readonly certificates: string;
  readonly privateKey: string;
}

const OUR_NAME = "Eight Blocks";
/** What Apple calls one, two and three times as large. */
const SCALES = [
  ["", 1],
  ["@2x", 2],
  ["@3x", 3],
] as const;
const PATIENCE_MS = 10_000;

const field = ({ key, label, says }: WalletLine) => ({ key, label: label.toUpperCase(), value: says });
/** On the back there is room, and addresses there can be pressed. */
const behind = ({ key, label, says }: WalletLine) => ({ key, label, value: says });
const rgb = (hex: string): string => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
};

export function whatStandsOnIt(
  card: WalletCard,
  { passType, teamId }: Pick<AppleWallet, "passType" | "teamId">,
  asks: { readonly at: string; readonly word: string },
): object {
  const scan = {
    format: "PKBarcodeFormatQR",
    message: card.scan.holds,
    messageEncoding: "iso-8859-1",
    altText: card.scan.below,
  };
  return {
    formatVersion: 1,
    passTypeIdentifier: passType,
    teamIdentifier: teamId,
    serialNumber: card.serial,
    organizationName: OUR_NAME,
    description: card.about,
    logoText: OUR_NAME,
    backgroundColor: rgb(card.colors.field),
    foregroundColor: rgb(card.colors.ink),
    labelColor: rgb(card.colors.soft),
    // It holds a name and a code. For somebody else there is a link of its own (App C.8).
    sharingProhibited: true,
    webServiceURL: asks.at,
    authenticationToken: asks.word,
    ...(card.near
      ? { locations: [{ latitude: card.near.lat, longitude: card.near.lng, relevantText: card.near.says }] }
      : {}),
    ...(card.until ? { expirationDate: card.until.toISOString().replace(/\.\d+Z$/, "Z") } : {}),
    ...(card.isOver ? { voided: true } : { barcodes: [scan] }),
    generic: {
      headerFields: [field(card.when)],
      primaryFields: [field(card.name)],
      secondaryFields: [field(card.at)],
      auxiliaryFields: card.rows.map(field),
      backFields: card.behind.map(behind),
    },
  };
}

async function picturesOf(card: WalletCard): Promise<PackedFile[]> {
  const own = await Promise.all(
    SCALES.flatMap(([end, times]) => [
      iconOf(29 * times).then((content) => ({ name: `icon${end}.png`, content })),
      logoOf(card.colors.ink, 30 * times).then((content) => ({ name: `logo${end}.png`, content })),
    ]),
  );
  const bag = card.picture ? await bagPicture(card.picture, [90, 180, 270]) : null;
  return [
    ...own,
    ...(bag ?? []).map((content, i) => ({ name: `thumbnail${SCALES[i]?.[0] ?? ""}.png`, content })),
  ];
}

/** Where Apple hears that a card has changed. `ca`: only for a pretend house in a test. */
export interface AppleHouse {
  readonly at: string;
  readonly ca?: string;
}
/** Only our certificate opens this door at Apple, and its owner is the only one who can speak for these cards. */
function askApple(
  { at, ca }: AppleHouse,
  door: { readonly cert: string; readonly key: string },
  path: string,
  headers: Readonly<Record<string, string>>,
): Promise<{ readonly status: number; readonly body: string }> {
  return new Promise((resolve, reject) => {
    const line = http2.connect(at, ca ? { ...door, ca } : door);
    const stop = (error: Error) => {
      line.destroy();
      reject(new HelperSilent("Apple push", { cause: error }));
    };
    line.once("error", stop);
    const call = line.request({ ":method": "POST", ":path": path, ...headers });
    call.setTimeout(PATIENCE_MS, () => stop(new Error("No answer")));
    call.once("error", stop);
    let status = 0;
    let body = "";
    call.once("response", (h) => {
      status = Number(h[":status"] ?? 0);
    });
    call.setEncoding("utf8");
    call.on("data", (part: string) => {
      body += part;
    });
    call.once("end", () => {
      line.close();
      resolve({ status, body });
    });
    call.end("{}");
  });
}

export function makeAppleWallet(
  settings: AppleWallet,
  house: AppleHouse = { at: "https://api.push.apple.com" },
): Pick<WalletCards, "appleFile" | "tellApple"> & { readonly until: Date } {
  const chain = readCertificates(settings.certificates, "APPLE_PASS_CERTIFICATE");
  const key = readKey(settings.privateKey, "APPLE_PASS_KEY");
  const [ours, theirs] = chain;
  // An iPhone says nothing about what it does not like. It just does not take the card. So we look before the first one is made.
  if (!ours?.checkPrivateKey(key))
    throw new Error("APPLE_PASS_KEY does not belong to APPLE_PASS_CERTIFICATE");
  if (!theirs || !ours.checkIssued(theirs))
    throw new Error(
      "Behind ours, APPLE_PASS_CERTIFICATE needs the one of Apple that vouches for it (WWDR, G4)",
    );
  const said = ours.subject.split("\n");
  if (!said.includes(`UID=${settings.passType}`) || !said.includes(`OU=${settings.teamId}`))
    throw new Error("APPLE_PASS_CERTIFICATE is for another APPLE_PASS_TYPE, or for another APPLE_TEAM_ID");
  const door = {
    cert: chain.map((c) => c.toString()).join("\n"),
    key: key.export({ type: "pkcs8", format: "pem" }).toString(),
  };
  return {
    until: new Date(ours.validTo),
    async appleFile(card, asks, now) {
      const files: PackedFile[] = [
        { name: "pass.json", content: Buffer.from(JSON.stringify(whatStandsOnIt(card, settings, asks))) },
        ...(await picturesOf(card)),
      ];
      // Apple wants the old kind of print here. The signature under the list has the new one.
      const print = (content: Uint8Array) => createHash("sha1").update(content).digest("hex");
      const list = Buffer.from(
        JSON.stringify(Object.fromEntries(files.map((f) => [f.name, print(f.content)]))),
      );
      return packed([
        ...files,
        { name: "manifest.json", content: list },
        { name: "signature", content: signatureBeside(list, { chain, key, at: now }) },
      ]);
    },
    async tellApple(address) {
      const { status, body } = await askApple(house, door, `/3/device/${encodeURIComponent(address)}`, {
        // An empty message, and none of the kinds that Apple has names for: those are for apps.
        "apns-topic": settings.passType,
      });
      if (status === 200) return "told";
      const reason = /"reason"\s*:\s*"(\w+)"/.exec(body)?.[1] ?? "";
      if (status === 410 || reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic") return "gone";
      if (status >= 500 || status === 429) throw new HelperSilent("Apple push");
      throw new Error(`Apple refused news of a card: ${status} ${reason}`.trim());
    },
  };
}

import { HelperSilent, type WalletCard, type WalletCards, type WalletLine } from "@eightblocks/core";
import { googleWord, keptFor } from "./google-word";
import { readKey, signedWord } from "./signed-word";

// Google keeps the cards of its wallet itself. We write there what a card says, and a phone hears of a change from Google
// (https://developers.google.com/wallet/reference/rest/v1/genericobject).

export interface GoogleWallet {
  /** The number under which Google knows us as a maker of cards. */
  readonly issuer: string;
  /** The account of our server, from its key file. */
  readonly email: string;
  readonly privateKey: string;
  /** Pictures have to be on the internet. */
  readonly webUrl: string;
}

const HOUSE = "https://walletobjects.googleapis.com/walletobjects/v1";
const PATIENCE_MS = 10_000;
const text = (value: string) => ({ defaultValue: { language: "en-US", value } });
const module = ({ key, label, says }: WalletLine) => ({ id: key, header: label, body: says });

/** What all our cards have in common: which lines stand on the front, and where. */
export function whatAllCardsHave(id: string): object {
  const line = (key: string) => ({
    firstValue: { fields: [{ fieldPath: `object.textModulesData['${key}']` }] },
  });
  return {
    id,
    classTemplateInfo: {
      cardTemplateOverride: {
        cardRowTemplateInfos: [
          { twoItems: { startItem: line("at"), endItem: line("when") } },
          { twoItems: { startItem: line("open"), endItem: line("kept") } },
        ],
      },
    },
  };
}
export function whatStandsThere(
  card: WalletCard,
  ids: { readonly card: string; readonly all: string },
  webUrl: string,
): object {
  return {
    id: ids.card,
    classId: ids.all,
    genericType: "GENERIC_TYPE_UNSPECIFIED",
    state: card.isOver ? "EXPIRED" : "ACTIVE",
    hexBackgroundColor: card.colors.field,
    logo: {
      sourceUri: { uri: `${webUrl}/pictures/wallet-mark.png` },
      contentDescription: text("Eight Blocks"),
    },
    cardTitle: text("Eight Blocks"),
    subheader: text(card.name.label),
    header: text(card.name.says),
    textModulesData: [card.at, card.when, ...card.rows, ...card.behind].map(module),
    ...(card.isOver
      ? {}
      : { barcode: { type: "QR_CODE", value: card.scan.holds, alternateText: card.scan.below } }),
    linksModuleData: { uris: [{ id: "order", uri: card.opens, description: "The page of your order" }] },
    ...(card.until ? { validTimeInterval: { end: { date: card.until.toISOString() } } } : {}),
  };
}

export function makeGoogleWallet(
  settings: GoogleWallet,
  now: () => Date,
): Pick<WalletCards, "keepAtGoogle" | "googleLink"> {
  const { issuer, email, webUrl } = settings;
  const key = readKey(settings.privateKey, "The private_key in GOOGLE_WALLET_KEY");
  const word = googleWord({
    email,
    key,
    scope: "https://www.googleapis.com/auth/wallet_object.issuer",
    helper: "Google Wallet",
    now,
  });
  const all = `${issuer}.pickup`;
  const idOf = (serial: string) => `${issuer}.${serial}`;

  async function ask(method: "POST" | "PUT", path: string, body: object): Promise<"done" | "missing"> {
    const answer = await fetch(`${HOUSE}/${path}`, {
      method,
      headers: { authorization: `Bearer ${await word.get()}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(PATIENCE_MS),
    }).catch((error: unknown) => {
      throw new HelperSilent("Google Wallet", { cause: error });
    });
    // 409: another one of us was faster.
    if (answer.ok || answer.status === 409) return "done";
    if (answer.status === 404) return "missing";
    if (answer.status === 401) word.forget();
    if (answer.status >= 500 || answer.status === 429 || answer.status === 401)
      throw new HelperSilent("Google Wallet");
    const said = await answer.text().catch(() => "");
    throw new Error(`Google refused a card: ${answer.status} ${said.slice(0, 200)}`.trim());
  }

  /** Changes it, or makes it if Google does not have it yet. */
  async function keep(kind: "genericClass" | "genericObject", id: string, body: object): Promise<void> {
    if ((await ask("PUT", `${kind}/${encodeURIComponent(id)}`, body)) === "missing")
      await ask("POST", kind, body);
  }
  /** Once for each start of our server, so that a new way to arrange them reaches Google. */
  const inCommon = keptFor(Number.POSITIVE_INFINITY, now, () =>
    keep("genericClass", all, whatAllCardsHave(all)),
  );

  return {
    async keepAtGoogle(card) {
      await inCommon.get();
      const id = idOf(card.serial);
      await keep("genericObject", id, whatStandsThere(card, { card: id, all }, webUrl));
    },
    googleLink: (serial, at) =>
      `https://pay.google.com/gp/v/save/${signedWord(
        key,
        { typ: "JWT" },
        {
          iss: email,
          aud: "google",
          typ: "savetowallet",
          iat: Math.floor(at.getTime() / 1000),
          origins: [],
          payload: { genericObjects: [{ id: idOf(serial), classId: all }] },
        },
      )}`,
  };
}

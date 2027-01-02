import type { FileStore, Pictures } from "../../ports/files";
import { HelperSilent } from "../../ports/helper-silent";
import type { Letter, LetterBox } from "../../ports/letter-box";
import type { ReceiptReader } from "../../ports/receipt-reader";
import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { SYSTEM, type Who } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import { LARGEST_FILE, openPaper, placeFor } from "../send-picture";
import type { Tx } from "../tx";
import { keepUntil, NOTHING_READ } from "./paying";

// Invoices that come by email (Web 17.3). A supplier writes to the shop's own address, or somebody of the team
// forwards. Each paper in the letter is read and waits for a yes, like a photo. Anybody can write to that address, so
// nothing in a letter is ever done, only kept.

/** docs/JOBS_AND_MESSAGES.md, part 6. */
export const PAPERS_IN_A_LETTER = 10;
export const PAPERS_A_DAY = 40;
/** A picture inside the text that is smaller than this is a logo. */
const LOGO_BYTES = 40_000;

export interface LetterDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
  readonly files: FileStore;
  readonly pictures: Pictures;
  readonly receiptReader: ReceiptReader;
  readonly letterBox: LetterBox;
}
const JOB: Who = { kind: "numbers" };

/** "blue-door" from "Blue-Door@costs.eightblocks.market". Null: another address. */
export function shopIn(address: string, domain: string): string | null {
  const at = address.trim().toLowerCase().lastIndexOf("@");
  const [name, host] = [
    address.trim().toLowerCase().slice(0, at),
    address
      .trim()
      .toLowerCase()
      .slice(at + 1),
  ];
  // Some programs add a word of their own: blue-door+invoices@…
  const slug = name.replace(/\+.*$/, "");
  return at > 0 && host === domain.toLowerCase() && /^[a-z0-9][a-z0-9-]*$/.test(slug) ? slug : null;
}

/** What may be a receipt: a PDF, or a picture that is no logo in the text. */
export const papersIn = (letter: Letter): Letter["papers"] =>
  letter.papers
    .filter((p) => p.size > 0 && p.size <= LARGEST_FILE)
    .filter((p) => /^application\/pdf$/i.test(p.type) || /\.pdf$/i.test(p.name) || /^image\//i.test(p.type))
    .filter((p) => !(p.isInline && /^image\//i.test(p.type) && p.size < LOGO_BYTES))
    .slice(0, PAPERS_IN_A_LETTER);

export function makeLetters(deps: LetterDeps) {
  const { unit, clock, secrets, files, pictures, receiptReader, letterBox } = deps;
  return {
    /** A letter is there. It is opened later: whoever tells us waits for an answer. */
    came: async (letter: { readonly id: string; readonly to: readonly string[] }, domain: string) => {
      const slugs = new Set(letter.to.flatMap((a) => shopIn(a, domain) ?? []));
      await oneByOne([...slugs].slice(0, 3), (slug) =>
        unit.run(SYSTEM, async (tx) => {
          const shop = await tx.shops.withSlug(slug);
          if (!shop || !(await tx.once(`letter ${letter.id} ${shop.id}`))) return;
          await tx.outbox.add({ kind: "letter", about: { letterId: letter.id, shopId: shop.id } });
        }),
      );
    },

    /** Finds the papers in it. Each is fetched and read on its own, so one that is broken stops no other. */
    open: async (letterId: string, shopId: string): Promise<void> => {
      const letter = await letterBox.open(letterId);
      if (!letter) return;
      const papers = papersIn(letter);
      await unit.run(SYSTEM, async (tx) => {
        if (!(await tx.once(`letter opened ${letterId} ${shopId}`))) return;
        for (const p of papers) {
          await tx.outbox.add({ kind: "letter_paper", about: { letterId, paperId: p.id, shopId } });
        }
        if (papers.length > 0) return;
        // Whoever forwarded it wonders where it went. A stranger gets no answer from us.
        const sender = (await tx.team.members(shopId)).find(
          (m) => m.email.toLowerCase() === letter.address.toLowerCase(),
        );
        if (sender) {
          await tx.outbox.add({
            kind: "email",
            email: "no_paper_in_it",
            about: { shopId, userId: sender.userId, letterId },
          });
        }
      });
    },

    /** One paper: kept, read, and waiting for a yes. */
    keep: async (o: {
      readonly letterId: string;
      readonly paperId: string;
      readonly shopId: string;
    }): Promise<void> => {
      const done = `letter paper ${o.letterId} ${o.paperId} ${o.shopId}`;
      const now = clock.now();
      const today = await unit.run(JOB, (tx) =>
        tx.numbers.papersSince(o.shopId, new Date(now.getTime() - 86_400_000)),
      );
      if (today >= PAPERS_A_DAY) return;
      const letter = await letterBox.open(o.letterId);
      const bytes = letter && (await letterBox.paper(o.letterId, o.paperId, LARGEST_FILE));
      const paper = bytes ? await openPaper(pictures, bytes) : null;
      if (!letter || !paper) return;
      let words = NOTHING_READ;
      if (receiptReader.works) {
        try {
          words = (await receiptReader.read({ bytes: paper.bytes, type: paper.type })) ?? NOTHING_READ;
        } catch (error) {
          if (!(error instanceof HelperSilent)) throw error;
        }
      }
      const key = placeFor("receipt", secrets, paper.type);
      await files.put({ key, bytes: paper.bytes, type: paper.type });
      const isNew = await unit.run(JOB, async (tx) => {
        if (!(await tx.once(done))) return false;
        const shop = await tx.numbers.shop(o.shopId);
        const payees = await tx.numbers.payees(o.shopId);
        const known = words.paidTo ? payees.get(words.paidTo.toLowerCase()) : undefined;
        const receiptId = await tx.numbers.addReceipt(
          o.shopId,
          {
            fileKey: key,
            cameBy: "email",
            from: letter.from.slice(0, 120),
            words: { ...words, category: known ?? words.category },
            keepUntil: keepUntil(words.paidOn ?? localTime(now, shop.timeZone).day),
          },
          now,
        );
        await tx.numbers.tell("invoice_came", o.shopId, { receiptId }, now);
        return true;
      });
      if (!isNew) await files.remove([key]);
    },
  };
}

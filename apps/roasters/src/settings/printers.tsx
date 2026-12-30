import { usePress } from "@eightblocks/phone/api/use-press";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { isIphone } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { Pane } from "../kit/pane";
import { Choice, Hint, Tile } from "../kit/parts";
import { paths } from "../paths";
import { choosePrinter } from "../print/printer";
import { type PrintsOn, rememberPrinter, usePrinters } from "../print/printers";
import { ON_A_SHEET, printTestSticker, type StickerPaper } from "../print/stickers";
import { useShop } from "../shop/shop";

/** On which paper the stickers of this device come out, on which printer, and one to try it (4.9, 12.4). */
export function PrintersPage() {
  const { work } = useShop();
  const [paper, setPaper] = useKept<StickerPaper>("sticker_paper", "roll");
  const printers = usePrinters();
  const { busy, wrong, run } = usePress();
  const line = (key: StickerPaper, title: string, sub: string) => (
    <Row
      title={title}
      sub={sub}
      unmarked
      picture={<Choice on={paper === key} />}
      on={paper === key}
      onPress={() => {
        feel.tick();
        // Letter paper lies in another printer than a roll.
        if (key !== paper) rememberPrinter("stickers", null);
        setPaper(key);
      }}
    />
  );
  const printer = (on: PrintsOn, title: string) => (
    <Row
      title={title}
      sub={printers[on]?.name ?? "It asks with the first one"}
      picture={<Tile icon="printer" />}
      busy={busy}
      onPress={() => void run(() => choosePrinter(on))}
    />
  );
  return (
    <Pane title="Printers" home={paths.shop} gap={14}>
      <T k="body" tone="soft">
        {isIphone
          ? "Every printer with AirPrint in your Wi-Fi works. Once it is chosen, this device prints on it without a question."
          : "Every printer works that this device finds in your Wi-Fi. It asks each time, and the last one stands there already."}
      </T>
      <Rows title="Stickers for the bags" inset={58}>
        {line("roll", "On a roll", "4 by 2 inches, for a label printer")}
        {line(
          "sheet",
          "On a sheet",
          `${w.sentence(w.numberWord(ON_A_SHEET))} on letter paper. It goes on where the last sheet ended`,
        )}
      </Rows>
      <Rows inset={62}>
        {isIphone ? printer("stickers", "Printer for stickers") : null}
        {isIphone ? printer("labels", "Printer for box labels") : null}
        <Row
          title="Print one to try it"
          picture={<Tile icon="tag" />}
          busy={busy}
          onPress={() => void run(() => printTestSticker({ shop: w.shortShop(work.name), paper }))}
        />
      </Rows>
      <Wrong>{wrong}</Wrong>
      <Hint icon="truck">
        Labels for boxes are 4 by 6 inches. On letter paper they come out in the same size.
      </Hint>
    </Pane>
  );
}

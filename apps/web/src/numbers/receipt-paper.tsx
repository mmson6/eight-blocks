import { ButtonLink, Muted, Stack } from "@eightblocks/ui";

/** The picture of a receipt, or the way to open its PDF. The address works for an hour. */
export const ReceiptPaper = ({ url, isPdf }: { readonly url: string; readonly isPdf: boolean }) =>
  isPdf ? (
    <div className="receipt-paper">
      <Stack gap={12}>
        <Muted>It is a PDF.</Muted>
        <ButtonLink look="second" small outside to={url}>
          Open it
        </ButtonLink>
      </Stack>
    </div>
  ) : (
    <a className="receipt-paper" href={url} target="_blank" rel="noopener">
      <img src={url} alt="The receipt. Opens large in a new tab." />
    </a>
  );

/** What somebody did before the scripts of the page were there. */
export interface Early {
  /** Every field they touched, with what stood in it last. */
  readonly typed: Map<Element, { readonly value: string; readonly checked?: boolean }>;
  /** The button they pressed last, or the form they sent. */
  last:
    | { readonly press: HTMLElement }
    | { readonly send: HTMLFormElement; readonly by: HTMLElement | null }
    | null;
  /** The page listens by itself now. */
  over: boolean;
}

/**
 * A page can be read and touched before its scripts have come, on a slow phone for some seconds. Whoever types their email in that time
 * and presses the button would lose both: the button does nothing yet, and a form without its script sends itself to the same page, with
 * the email in the address. So these few lines stand in the page itself, before everything else. They remember what was typed and what
 * was pressed, and `CatchUp` (catch-up.tsx) does it as soon as the page can.
 *
 * Links, and forms that have an `action`, work without a script. They are left alone.
 *
 * It runs as it stands here, so it may only say what every browser understands that Next supports.
 */
export const EARLY = `(() => {
  const early = { typed: new Map(), last: null, over: false };
  window.early = early;
  const on = (name, what) => addEventListener(name, (event) => { if (!early.over) what(event, event.target); }, true);
  const keep = (_, field) => { early.typed.set(field, { value: field.value, checked: field.checked }); };
  on("input", keep);
  on("change", keep);
  on("click", (event, target) => {
    const press = target.closest && target.closest("button");
    if (!press || press.type !== "button") return;
    event.stopImmediatePropagation();
    early.last = { press };
  });
  on("submit", (event, send) => {
    if (send.hasAttribute("action")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    early.last = { send, by: event.submitter };
  });
})();`;

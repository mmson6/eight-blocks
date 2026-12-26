// A browser that translates a page throws our texts away and puts its own there: Chrome an element around each, Safari another text.
// React does not notice. It goes on writing into the text that nobody sees, so a button shows the price of before, or it looks for a
// text that is gone, and the page breaks (https://github.com/facebook/react/issues/11538). This leads its hand to what stands there
// now. A page that nobody translates behaves as ever.

/** The text of ours that is gone, and what stands in its place. */
const instead = new WeakMap<Node, Node>();
let hasBegun = false;

const isText = (node: Node): boolean => node.nodeType === Node.TEXT_NODE;
const isTheirs = (node: Node | null | undefined): node is Node => node?.nodeName === "FONT";

/** Somebody has this page translated by a browser that says so. Safari does not say it. */
export const isTranslated = (): boolean =>
  typeof document !== "undefined" &&
  (/\btranslated-/.test(document.documentElement.className) || document.querySelector("font") !== null);

/** What stands where a text of ours stood. */
function remember(changes: readonly MutationRecord[]): void {
  /** Per element, for a browser that only changes one text for another: what went, and what came. */
  const gone = new Map<Node, Node[]>();
  const came = new Map<Node, Node[]>();
  for (const change of changes) {
    for (const node of change.addedNodes) {
      if (isText(node) && node.isConnected)
        came.set(change.target, [...(came.get(change.target) ?? []), node]);
    }
    for (const node of change.removedNodes) {
      if (!isText(node) || node.isConnected) continue;
      // Both in one step, or first theirs in front of or behind ours, and then ours away.
      const theirs = [...change.addedNodes, change.previousSibling, change.nextSibling].find(isTheirs);
      if (theirs) instead.set(node, theirs);
      else gone.set(change.target, [...(gone.get(change.target) ?? []), node]);
    }
  }
  for (const [where, ours] of gone) {
    const theirs = came.get(where) ?? [];
    if (theirs.length !== ours.length) continue;
    for (const [n, node] of ours.entries()) instead.set(node, theirs[n] as Node);
  }
}

export function followTranslations(): void {
  if (hasBegun) return;
  hasBegun = true;
  const watch = new MutationObserver(remember);
  watch.observe(document.documentElement, { childList: true, subtree: true });

  /** What stands there now. Asks first for what the browser has changed a moment ago. */
  const now = (node: Node): Node | undefined => {
    remember(watch.takeRecords());
    let last = instead.get(node);
    // They may have changed it more than once.
    while (last && !last.isConnected && instead.has(last)) last = instead.get(last);
    return last?.isConnected ? last : undefined;
  };

  const { get, set } = Object.getOwnPropertyDescriptor(Node.prototype, "nodeValue") as Required<
    Pick<PropertyDescriptor, "get" | "set">
  >;
  Object.defineProperty(Node.prototype, "nodeValue", {
    configurable: true,
    enumerable: true,
    get,
    set(this: Node, value: string | null) {
      set.call(this, value);
      if (this.isConnected || !isText(this)) return;
      const theirs = now(this);
      // The browser sees the new words and translates them, too.
      if (theirs) theirs.textContent = value;
    },
  });

  const { removeChild, insertBefore } = Node.prototype;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode === this || !isText(child)) return removeChild.call(this, child) as T;
    const theirs = now(child);
    if (!theirs && !isTranslated()) return removeChild.call(this, child) as T;
    if (theirs?.parentNode === this) removeChild.call(this, theirs);
    return child;
  };
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, before: Node | null): T {
    if (!before || before.parentNode === this || !isText(before))
      return insertBefore.call(this, node, before) as T;
    const theirs = now(before);
    if (!theirs && !isTranslated()) return insertBefore.call(this, node, before) as T;
    return insertBefore.call(this, node, theirs?.parentNode === this ? theirs : null) as T;
  };
}

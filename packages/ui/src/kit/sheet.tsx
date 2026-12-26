"use client";

import { type CSSProperties, type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { IconButton } from "./actions";

/**
 * A panel over the page: from below on a phone, in the middle on a computer. The browser keeps the focus in it and
 * closes it with Esc. `onClose` is where the page takes it away.
 */
export function Sheet({
  title,
  onClose,
  children,
  width = 560,
  hideTitle,
}: {
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly width?: number;
  /** The content brings its own title. This one is only for a screen reader. */
  readonly hideTitle?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  // Closed while it still stands in the page. Only then does the browser put the focus back on the button that opened it.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc closes it, that is the keyboard's way
    <dialog
      ref={ref}
      className="sheet"
      style={{ "--sheet": `${width}px` } as CSSProperties}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet__body">
        <div className={hideTitle ? "sheet__close" : "row row--between row--top"}>
          <h2 id={id} className={hideTitle ? "sr-only" : "title title--section"}>
            {title}
          </h2>
          <IconButton icon="x" label="Close" onClick={onClose} className="sheet__x" />
        </div>
        {children}
      </div>
    </dialog>
  );
}

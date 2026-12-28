"use client";

import { useEffect } from "react";
import { flushSync } from "react-dom";
import type { Early } from "./early-script";

declare global {
  interface Window {
    early?: Early;
  }
}

/**
 * React believes that a field still holds what the server put there. It hears of a change only if the field had another value before, by
 * its own count. So the field gets another one first, past React, and then its own again.
 */
function sayAgain(field: Element, { value, checked }: { value: string; checked?: boolean }): void {
  if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) {
    field.checked = !checked;
    field.click();
    return;
  }
  if (field instanceof HTMLSelectElement) field.value = value;
  // The files that somebody chose are still in the field, and nobody can put them there again.
  if (field instanceof HTMLSelectElement || (field instanceof HTMLInputElement && field.type === "file")) {
    field.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
  const { selectionStart, selectionEnd } = field;
  field.value = `${value}.`;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set?.call(field, value);
  // An email or a number has no such place. Whoever is still typing goes on where they were.
  if (selectionStart !== null && document.activeElement === field)
    field.setSelectionRange(selectionStart, selectionEnd);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Does what somebody typed and pressed before the page was ready (early-script.ts). It comes last, so every other part is ready by then. */
export function CatchUp() {
  useEffect(() => {
    const { early } = window;
    if (!early) return;
    // Outside of React's own work, and in one go: nobody can type or press in between.
    const now = setTimeout(() => {
      if (early.over) return;
      early.over = true;
      // One after the other. A form that keeps all of its fields together would only take in the last one.
      for (const [field, was] of early.typed) if (field.isConnected) flushSync(() => sayAgain(field, was));
      const { last } = early;
      if (!last) return;
      if ("press" in last) last.press.click();
      else if (last.send.isConnected) last.send.requestSubmit(last.by);
    });
    return () => clearTimeout(now);
  }, []);
  return null;
}

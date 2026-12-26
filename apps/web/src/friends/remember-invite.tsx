"use client";

import { openInvite } from "@hereabouts/contracts";
import { useEffect, useRef } from "react";
import { askApi } from "../browser/api";

/** This browser remembers whose link was opened, until the first payment. */
export function RememberInvite({ word }: { readonly word: string }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    askApi(openInvite, { params: { word } }).catch(() => undefined);
  }, [word]);
  return null;
}

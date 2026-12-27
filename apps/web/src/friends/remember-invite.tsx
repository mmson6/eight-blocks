"use client";

import { openInvite } from "@eightblocks/contracts";
import { useEffect, useRef } from "react";
import { askApi } from "../browser/api";
import { untilHeard } from "../browser/until-heard";

/** This browser remembers whose link was opened, until the first payment. */
export function RememberInvite({ word }: { readonly word: string }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void untilHeard(() => askApi(openInvite, { params: { word } }));
  }, [word]);
  return null;
}

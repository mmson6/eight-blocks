"use client";

import { useEffect } from "react";
import { forgetGift } from "./typed";

/** Nobody has to keep the name and the email of a friend any longer in this tab. */
export function GiftIsPaid() {
  useEffect(forgetGift, []);
  return null;
}

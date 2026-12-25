"use client";

import { useEffect } from "react";
import { EMPTY_BAG } from "../bag/cookie";
import { saveBag } from "../bag/use-bag";

/** It is paid, so the bag of this browser is empty. */
export function BagIsPaid() {
  useEffect(() => saveBag(EMPTY_BAG), []);
  return null;
}

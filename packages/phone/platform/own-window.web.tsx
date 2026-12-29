import type { ReactNode } from "react";

/** A page in a browser has only one. */
export const OwnWindow = ({ children }: { readonly children: ReactNode }): ReactNode => children;

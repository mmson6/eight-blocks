import "server-only";
import { getOrder, type Order } from "@eightblocks/contracts";
import { redirect } from "next/navigation";
import { cache } from "react";
import { paths } from "../paths";
import { askForPage } from "./api";

export interface OrderParams {
  readonly params: Promise<{ number: string }>;
}

/** The order of an address. Somebody without an account comes with the link of their receipt. */
export const orderFor = cache(
  (number: string, page = ""): Promise<Order> =>
    askForPage(getOrder, { params: { number: number.toUpperCase() } }, paths.order(number, page)),
);

/** A page about something that is over: back to the order, which says how it stands. */
export const backToOrder = (number: string): never => redirect(paths.order(number));

export type Words = Promise<Readonly<Record<string, string | string[] | undefined>>>;
/** One word of the address, `?what=…` */
export const word = async (query: Words, name: string): Promise<string | undefined> => {
  const value = (await query)[name];
  return typeof value === "string" ? value : undefined;
};

import { receiptAgain } from "@eightblocks/contracts";
import { isEmail } from "@eightblocks/words";
import { expect, test } from "vitest";

/** What our server says about it: the same check stands at every call that takes an email. */
const serverTakes = (email: string): boolean => receiptAgain.body.safeParse({ email }).success;

const YES = [
  "dana@example.com",
  "lea@example.co",
  "d.o'neil+coffee@mail.example.co.uk",
  "1@a.io",
  "DANA@EXAMPLE.COM",
  "x_y-z@sub-domain.example.museum",
];
const NO = [
  "",
  "dana",
  "dana@example",
  "dana@example.c",
  "dana@example.c0m",
  "dana@@example.com",
  "dana@exa_mple.com",
  "dana@example..com",
  "da..na@example.com",
  ".dana@example.com",
  "dana.@example.com",
  "dana@-example.com",
  "da na@example.com",
  "dana@example.com, lea@example.com",
  "김@example.com",
  `${"d".repeat(195)}@example.com`,
];

test("a page takes an email exactly when the server does", () => {
  for (const email of [...YES, ...NO]) expect([email, isEmail(email)]).toEqual([email, serverTakes(email)]);
  expect(YES.every(isEmail)).toBe(true);
  expect(NO.some(isEmail)).toBe(false);
});

test("a space that the keyboard of a phone puts behind it does no harm", () => {
  expect(isEmail(" dana@example.com ")).toBe(true);
});

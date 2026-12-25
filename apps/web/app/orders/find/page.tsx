import type { Metadata } from "next";
import { BarePage } from "../../../src/frames/site";
import { FindOrder } from "../../../src/orders/find-form";
import { type Words, word } from "../../../src/server/order";

export const metadata: Metadata = { title: "Find your order", robots: { index: false } };

export default async function FindOrderPage({ searchParams }: { readonly searchParams: Words }) {
  return (
    <BarePage>
      <FindOrder old={(await word(searchParams, "old")) !== undefined} />
    </BarePage>
  );
}

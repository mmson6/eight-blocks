import { redirect } from "next/navigation";
import { paths } from "../../../src/paths";
import type { CompanyParams } from "../../../src/server/business";

/** The first page of a business is its order sheet. */
export default async function Page({ params }: CompanyParams) {
  redirect(paths.business((await params).company, "order"));
}

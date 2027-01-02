import { within } from "@eightblocks/phone/api/within";
import { paperPage } from "./html";
import { type Paper, print } from "./printer";

/** The labels of USPS are 4 by 6 inches. */
const SIZE = { width: 4, height: 6 } as const;

const PATIENCE = 30_000;
/** The picture itself instead of its address: what prints does not wait for a picture that is still on its way. */
const inPage = (url: string): Promise<string> =>
  within(PATIENCE, async (signal) => {
    const answer = await fetch(url, { signal });
    if (!answer.ok) throw new Error(`The label did not come: ${answer.status}`);
    const file = await answer.blob();
    return new Promise((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result));
      reader.onerror = () => fail(new Error("The label cannot be read"));
      reader.readAsDataURL(file);
    });
  });

export const labelsPaper = (pictures: readonly string[]): Paper => ({
  ...SIZE,
  on: "labels",
  html: paperPage({
    ...SIZE,
    css: "img { display: block; width: 4in; height: 6in; object-fit: contain; page-break-after: always } img:last-child { page-break-after: auto }",
    body: pictures.map((p) => `<img src="${p}" alt="">`).join(""),
  }),
});

/** One label after the other, each on its own piece of paper. */
export const printLabelsOf = async (urls: readonly string[]): Promise<boolean> =>
  print(labelsPaper(await Promise.all(urls.map(inPage))));

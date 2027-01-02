/** Words of somebody else in a page that we make: a name with "<" in it stays a name. */
export const safe = (text: string): string => text.replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);

/** A page for a printer: so large is the paper, and nothing around it. */
export const paperPage = (o: {
  readonly width: number;
  readonly height: number;
  readonly css: string;
  readonly body: string;
}): string => `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
@page { size: ${o.width}in ${o.height}in; margin: 0 }
* { box-sizing: border-box; margin: 0; padding: 0 }
body { font-family: -apple-system, "Google Sans", Roboto, Helvetica, Arial, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact }
${o.css}
</style></head><body>${o.body}</body></html>`;

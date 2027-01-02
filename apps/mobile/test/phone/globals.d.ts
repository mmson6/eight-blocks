/** What the files of this folder leave for each other. */
declare global {
  var OUR_CONFIG: { readonly extra: { readonly site: string } };
  /** The line of this computer. */
  var lineOut: typeof fetch;
  var phone: {
    readonly locked: Map<string, string>;
    readonly kept: Map<string, string>;
    readonly line: { readonly open: number };
    readonly notices: { tap(response: object): void; arrive(notice: object): void };
  };
}

export {};

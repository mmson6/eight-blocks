/** Another company's computer does not answer. Nothing has happened, or we do not know yet. */
export class HelperSilent extends Error {
  override readonly name = "HelperSilent";
  /** It said when it answers again: what our plan there allows is used up until then. */
  readonly until: Date | null;
  constructor(
    readonly helper: string,
    { until, ...options }: ErrorOptions & { readonly until?: Date } = {},
  ) {
    super(
      until ? `${helper} does not answer before ${until.toISOString()}` : `${helper} does not answer`,
      options,
    );
    this.until = until ?? null;
  }
}

/** Some answers are only nice to have. If the other side is silent, we go on without them. */
export async function orWithout<T, D>(ask: () => Promise<T>, without: D): Promise<T | D> {
  try {
    return await ask();
  } catch (error) {
    if (error instanceof HelperSilent) return without;
    throw error;
  }
}

/** Another company's computer does not answer. Nothing has happened, or we do not know yet. */
export class HelperSilent extends Error {
  override readonly name = "HelperSilent";
  constructor(
    readonly helper: string,
    options?: ErrorOptions,
  ) {
    super(`${helper} does not answer`, options);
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

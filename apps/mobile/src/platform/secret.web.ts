/** A browser keeps its cookies itself. */
export const secret = {
  get: (_name: string): string | null => null,
  set: (_name: string, _value: string): void => undefined,
  remove: (_name: string): void => undefined,
};

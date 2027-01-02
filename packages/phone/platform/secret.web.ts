/** A browser keeps its cookies itself. */
export const secret = {
  isShut: (): boolean => false,
  get: (_name: string): string | null => null,
  set: (_name: string, _value: string): void => undefined,
};

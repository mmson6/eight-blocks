/** The same in a browser, for tests and pictures. */
export const kept = {
  get: (key: string): string | null => window.localStorage.getItem(key),
  set: (key: string, value: string): void => window.localStorage.setItem(key, value),
  remove: (key: string): void => window.localStorage.removeItem(key),
};

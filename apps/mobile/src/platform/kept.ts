import Storage from "expo-sqlite/kv-store";

/** What stays on this phone: the bag, the area, a few choices. Nothing of it opens anything (that is `secret.ts`). */
export const kept = {
  get: (key: string): string | null => Storage.getItemSync(key),
  set: (key: string, value: string): void => Storage.setItemSync(key, value),
  remove: (key: string): void => {
    Storage.removeItemSync(key);
  },
};

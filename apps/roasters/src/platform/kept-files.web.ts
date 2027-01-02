const all = new Map<string, Uint8Array>();
/** A browser under test keeps them only as long as its page is open. */
export const keptFiles = {
  write: async (name: string, bytes: Uint8Array): Promise<void> => void all.set(name, bytes),
  read: async (name: string): Promise<Uint8Array<ArrayBuffer> | null> => {
    const bytes = all.get(name);
    return bytes ? new Uint8Array(bytes) : null;
  },
  remove: (name: string): void => void all.delete(name),
};

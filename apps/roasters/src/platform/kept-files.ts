import { File, Paths } from "expo-file-system";

const at = (name: string) => new File(Paths.document, name);
/** A picture that waits for a signal stays on the device, also when the app is closed. */
export const keptFiles = {
  write: async (name: string, bytes: Uint8Array): Promise<void> => at(name).write(bytes),
  /** null: it is gone. */
  read: async (name: string): Promise<Uint8Array<ArrayBuffer> | null> => {
    const file = at(name);
    return file.exists ? new Uint8Array(await file.arrayBuffer()) : null;
  },
  remove: (name: string): void => {
    const file = at(name);
    if (file.exists) file.delete();
  },
};

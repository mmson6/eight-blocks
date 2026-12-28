import { useCallback, useState } from "react";

export type Wrongs = Readonly<Record<string, string | undefined>>;

/** What is wrong in a form, by field. A sentence goes as soon as somebody changes what it is about, and the others stay. */
export function useWrongs() {
  const [wrong, setWrong] = useState<Wrongs>({});
  const clear = useCallback(
    (field: string) => setWrong((now) => (now[field] === undefined ? now : { ...now, [field]: undefined })),
    [],
  );
  return { wrong, setWrong, clear };
}

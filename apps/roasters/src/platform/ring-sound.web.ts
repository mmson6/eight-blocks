export type RingSound = "here" | "sold";

/** A browser under test makes no sound. It counts them. */
export function ring(which: RingSound): void {
  const heard = window as unknown as { rings?: string[] };
  heard.rings = [...(heard.rings ?? []), which];
}

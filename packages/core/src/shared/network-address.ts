/**
 * What counts as one visitor for the limits against misuse. A home with the newer kind of address (IPv6) has billions of them and
 * can take another one for each call. The first half is what its provider gave it, so that half is one visitor. An old address that
 * is written the new way, "::ffff:203.0.113.7", is the old one.
 */
export function oneVisitor(address: string): string {
  const typed = address.trim().toLowerCase().replace(/%.*$/, "");
  const old = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(typed)?.[1];
  if (old) return old;
  if (!typed.includes(":")) return typed;
  const [head = "", tail] = typed.split("::");
  const parts = (text: string): string[] => text.split(":").filter(Boolean);
  const [left, right] = [parts(head), parts(tail ?? "")];
  // "::" stands for as many zeros as are missing.
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const all = [...left, ...Array.from({ length: zeros }, () => "0"), ...right];
  const half = all.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, ""));
  return `${half.join(":")}::`;
}

/** What stands there after a key of ours was pressed: "146.5". One point, one place after it, and no more than five numbers. */
export function typeKey(text: string, key: string, places = 1): string {
  if (key === "back") return text.slice(0, -1);
  if (key === ".") return text.includes(".") ? text : `${text || "0"}.`;
  const next = text === "0" ? key : `${text}${key}`;
  const [whole = "", part = ""] = next.split(".");
  return whole.length > 5 || part.length > places ? text : next;
}

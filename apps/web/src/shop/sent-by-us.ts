/** Their own website, with our name in its address. So whoever runs it sees in its numbers how many people we sent. */
export function sentByUs(website: string): string {
  if (!URL.canParse(website)) return website;
  const to = new URL(website);
  if (!to.searchParams.has("utm_source")) to.search += `${to.search ? "&" : "?"}utm_source=eightblocks`;
  return to.href;
}

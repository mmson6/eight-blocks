const PATHS = {
  pin: '<path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.800-6 10-6 10z"/><circle cx="12" cy="11" r="2"/>',
  bag: '<path d="M6 8h12l-1 12H7z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/>',
  menu: '<path d="M4 8h16M4 16h16"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  heart:
    '<path d="M12 20s-7-4.300-7-9.600A3.900 3.900 0 0 1 12 8a3.900 3.900 0 0 1 7 2.400C19 15.700 12 20 12 20z"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500h4"/>',
  down2: '<path d="M6 9.500l6 6 6-6"/>',
  up2: '<path d="M6 14.500l6-6 6 6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  out: '<path d="M8 16L17 7M9 7h8v8"/>',
  bean: '<ellipse cx="12" cy="12" rx="6" ry="9" transform="rotate(30 12 12)"/><path d="M8.500 18c2.200-3.200.8-5.400 3.200-7.200s2-3.800 3.300-4.800"/>',
  box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.500-4.500"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.500 20c1.400-3.600 4.200-5 7.500-5s6.100 1.400 7.500 5"/>',
  card: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10.500h18"/>',
  mail: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M4 8l8 6 8-6"/>',
  truck:
    '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7.500" cy="17.500" r="1.800"/><circle cx="17" cy="17.500" r="1.800"/>',
  filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  money: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.500"/>',
  chart: '<path d="M4 20h16M7 20v-7M12 20V6M17 20v-10"/>',
  shop: '<path d="M4 10l1.500-5h13L20 10M5 10v10h14V10M4 10h16"/><path d="M10 20v-5h4v5"/>',
  qr: '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20h2"/>',
  team: '<circle cx="9" cy="9" r="3"/><path d="M3.500 19c1-3 3-4.300 5.500-4.300s4.500 1.300 5.500 4.300"/><path d="M15.500 6.300a3 3 0 0 1 0 5.400M17 14.900c1.800.5 3 1.800 3.500 4.100"/>',
  alert: '<circle cx="12" cy="12" r="8.500"/><path d="M12 8v5M12 16v.2"/>',
  cam: '<path d="M4 8h4l1.500-2.500h5L16 8h4v11H4z"/><circle cx="12" cy="13" r="3.300"/>',
  print: '<path d="M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z"/>',
  up: '<path d="M12 16V5M8 9l4-4 4 4M5 19h14"/>',
  down: '<path d="M12 5v11M8 12l4 4 4-4M5 19h14"/>',
  more: '<path d="M5 12h.1M12 12h.1M19 12h.1" stroke-width="3"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
  drag: '<path d="M9 6h.1M15 6h.1M9 12h.1M15 12h.1M9 18h.1M15 18h.1" stroke-width="2.600"/>',
  edit: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>',
  star: '<path d="M12 4l2.400 5 5.500.700-4 3.800 1 5.500-4.900-2.700L7.100 19l1-5.500-4-3.800 5.500-.7z"/>',
  grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  gift: '<path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0"/>',
  repeat: '<path d="M5 11a6 6 0 0 1 11-3l2 2M19 13a6 6 0 0 1-11 3l-2-2M18 5v5h-5M6 19v-5h5"/>',
} as const;

export type IconName = keyof typeof PATHS;

/** A line drawing beside a word. It never stands for the word, so a screen reader skips it. */
export function Icon({ name, size = 20, stroke = 1.7 }: { name: IconName; size?: number; stroke?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: "none" }}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: our own drawings from the list above
      dangerouslySetInnerHTML={{ __html: PATHS[name] }}
    />
  );
}

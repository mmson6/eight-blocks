import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useLook } from "../look/look";
import { useField } from "./text";

type Part =
  | string
  | { readonly circle: readonly [x: number, y: number, r: number] }
  | { readonly rect: readonly [x: number, y: number, w: number, h: number, round: number] }
  /** Drawn thicker: the dots of "more". */
  | { readonly dots: string };

/** Lines on 24 × 24, drawn for the app. The name says what the sign means, not what it shows. */
const ICONS = {
  back: ["M14.5 5l-7 7 7 7"],
  backArrow: ["M20 12H5M11 6l-6 6 6 6"],
  next: ["M9.5 6l6 6-6 6"],
  down: ["M6 9.5l6 6 6-6"],
  up: ["M6 14.5l6-6 6 6"],
  close: ["M6 6l12 12M18 6L6 18"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  plus: ["M12 5v14M5 12h14"],
  minus: ["M5 12h14"],
  out: ["M8 16L17 7M9.5 7H17v7.5"],
  more: [{ dots: "M6 12h.01M12 12h.01M18 12h.01" }],
  moreUpright: [{ dots: "M12 6h.01M12 12h.01M12 18h.01" }],
  search: [{ circle: [11, 11, 6.5] }, "M20 20l-4.3-4.3"],
  bag: ["M5.5 8h13l-1 12h-11z", "M9 8V7a3 3 0 0 1 6 0v1"],
  bell: ["M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 1.5h-15z", "M10 20.5h4"],
  bellOff: ["M7 8.6A6 6 0 0 1 18 11v4.5M6 12v4.500L4.500 18H16", "M10 20.5h4M4 4l16 16"],
  map: ["M4 6l5.5-2 5 2L20 4v14l-5.5 2-5-2L4 20zM9.5 4v14M14.5 6v14"],
  pin: ["M12 21s-6.5-5.4-6.5-10.5a6.5 6.5 0 1 1 13 0C18.500 15.6 12 21 12 21z", { circle: [12, 10.5, 2.3] }],
  arrow: ["M20 4L3.5 11l7 2.5L13 20.5z"],
  share: ["M12 15V4M8.500 7L12 3.500 15.500 7M7 10H5.500v10h13V10H17"],
  shareAndroid: [
    { circle: [17, 5.5, 2.3] },
    { circle: [7, 12, 2.3] },
    { circle: [17, 18.5, 2.3] },
    "M9 10.900l6-4.200M9 13.100l6 4.200",
  ],
  today: ["M4 18h16M7 14.500a5 5 0 0 1 10 0M12 4v4M5 8.500l1.600 1.600M19 8.500l-1.600 1.600"],
  shop: ["M4 10l1.500-5.500h13L20 10M5 10v10h14V10M4 10h16M10 20v-5h4v5"],
  orders: ["M4 8l8-4 8 4v8l-8 4-8-4z", "M4 8l8 4 8-4M12 12v8"],
  shelf: ["M4 19.500h16M6.500 19.500V9l1-1.500h3L11.500 9v10.500M14 19.500V6.500l1-1.500h2.500l1 1.500v13"],
  truck: ["M3 7h11v9H3zM14 10h4l3 3v3h-7z", { circle: [7.5, 17.5, 1.8] }, { circle: [17, 17.5, 1.8] }],
  card: [{ rect: [3, 6, 18, 12.5, 2] }, "M3 10.300h18M6.500 15h4"],
  person: [{ circle: [12, 8, 4] }, "M4.500 20c1.200-3.800 4-5.500 7.500-5.500s6.300 1.700 7.500 5.500"],
  people: [
    { circle: [9, 8.5, 3.3] },
    "M3 19c.9-3.200 3-4.700 6-4.700s5.100 1.500 6 4.700M15.500 5.600a3.300 3.300 0 0 1 0 5.900M17.500 14.700c1.900.6 3 2 3.500 4.300",
  ],
  undo: ["M9 7L4.500 11.500 9 16M5 11.500h9a5 5 0 0 1 0 10h-2"],
  mail: [{ rect: [3, 6, 18, 12.5, 2] }, "M4 8l8 5.500L20 8"],
  pen: ["M5 19l1-4L16 5l3 3L9 18z"],
  gear: [
    { circle: [12, 12, 3] },
    "M12 3.500v2.700M12 17.800v2.700M3.500 12h2.700M17.800 12h2.700M6 6l1.900 1.900M16.100 16.100L18 18M18 6l-1.900 1.900M7.900 16.100L6 18",
  ],
  talk: ["M4 5.500h16v11h-9L6.500 20v-3.500H4z"],
  wallet: ["M4 6.500h15v3M4 6.500v12h16v-9H4", { dots: "M15.500 14h1.500" }],
  help: [
    { circle: [12, 12, 8.5] },
    "M9.700 9.700a2.400 2.400 0 1 1 3.500 2.100c-.8.500-1.200 1-1.200 1.900M12 16.700v.1",
  ],
  info: [{ circle: [12, 12, 8.5] }, "M12 11v5.500M12 7.600v.1"],
  face: [
    "M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16M9 9.500v1.500M15 9.500v1.500M12 9.500v3.500h-1M9 15.500c1.700 1.300 4.300 1.300 6 0",
  ],
  camera: ["M4 8h4l1.500-2.500h5L16 8h4v11H4z", { circle: [12, 13, 3.3] }],
  clock: [{ circle: [12, 12, 8.3] }, "M12 7.500V12l3 2"],
  cup: ["M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 9.500h1.500a2.500 2.500 0 0 1 0 5H16"],
  key: [{ circle: [8, 12, 4] }, "M12 12h8.500v3M17 12v2.500"],
  play: ["M8 5l11 7-11 7z"],
  pause: ["M9 6v12M15 6v12"],
  leaf: [
    "M5 19C4.500 10.500 9.500 5.500 19.500 4.500 20 14 15.500 19.500 8.500 18.500",
    "M4 20.500c2-4.500 5-7.500 9-9.500",
  ],
  heart: [
    "M12 19.500S4.500 15 4.500 9.800A4 4 0 0 1 12 7.900a4 4 0 0 1 7.500 1.900c0 5.200-7.500 9.700-7.500 9.700z",
  ],
  star: ["M12 4l2.400 5 5.600.8-4 3.900.9 5.500-4.900-2.600-4.900 2.600.9-5.500-4-3.900 5.600-.8z"],
  gift: [
    "M4 9.500h16V13H4zM5.500 13h13v7.500h-13zM12 9.500v11M12 9.500S7.500 9.300 7.500 6.700 11 4.500 12 9.500zm0 0s4.500-.2 4.500-2.800S13 4.500 12 9.500z",
  ],
  repeat: [
    "M5 11V9.500A2.500 2.500 0 0 1 7.500 7H19M16 4l3 3-3 3M19 13v1.500a2.500 2.500 0 0 1-2.500 2.500H5M8 20l-3-3 3-3",
  ],
  trash: ["M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.500 10.500v5.500M13.500 10.500v5.500"],
  calendar: [{ rect: [4, 5.5, 16, 14.5, 2] }, "M4 10h16M8.500 3.500v4M15.500 3.500v4"],
  lock: [{ rect: [5.5, 10.5, 13, 9.5, 2] }, "M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"],
  phone: [
    "M6.500 4h3l1.500 4-2 1.500a10 10 0 0 0 5.500 5.500l1.500-2 4 1.500v3a2 2 0 0 1-2.200 2A15.500 15.500 0 0 1 4.500 6.200 2 2 0 0 1 6.500 4z",
  ],
  sun: [
    { circle: [12, 12, 3.8] },
    "M12 3.500v2M12 18.500v2M3.500 12h2M18.500 12h2M6 6l1.400 1.400M16.600 16.600L18 18M18 6l-1.400 1.400M7.400 16.600L6 18",
  ],
  moon: ["M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"],
  warning: ["M12 4.500l8.500 15h-17zM12 10v4.500M12 17v.1"],
  receipt: [
    "M6 3.500h12V20.500l-2-1.300-2 1.300-2-1.300-2 1.300-2-1.300-2 1.300zM9 8h6M9 11.500h6M9 15h3.500",
  ],
  signOut: ["M13.500 4.500H6v15h7.500M10.500 12H20M17 8.500l3.500 3.500-3.500 3.500"],
  points: [{ circle: [12, 12, 8.3] }, "M10 16.500v-9h2.700a2.700 2.700 0 0 1 0 5.400H10"],
  qr: [
    { rect: [4, 4, 6.5, 6.5, 1] },
    { rect: [13.5, 4, 6.5, 6.5, 1] },
    { rect: [4, 13.5, 6.5, 6.5, 1] },
    "M14 14h2.500v2.500H14zM20 14v2M17.500 20H20v-1.500M14 20v-1",
  ],
  box: ["M4 8l8-4 8 4v8l-8 4-8-4z", "M4 8l8 4 8-4M12 12v8M8 6l8 4"],
  house: ["M4 11.500L12 4.500l8 7M6 10v9.500h12V10M10 19.500v-5h4v5"],
  bolt: ["M13 3L6 13.500h5L10 21l8-11h-5.500z"],
  photo: [{ rect: [4, 5, 16, 14, 2] }, { circle: [9, 10, 1.6] }, "M5 17l4.500-4 3 2.500 3-3L20 16.500"],
  noSignal: [
    "M4 4l16 16M8.500 15.500a5 5 0 0 1 6-.6M5.500 12a9.500 9.500 0 0 1 4-2.400M18.500 12a9.500 9.500 0 0 0-5-2.600",
    { dots: "M12 19h.01" },
  ],
  drop: ["M12 4s5.500 6 5.500 9.800a5.500 5.500 0 0 1-11 0C6.500 10 12 4 12 4z"],
  light: ["M8 3.500h8v3.500l-2 2.500V20h-4V9.500L8 7zM8 7h8M12 12.500v2"],
  /** Take it here and move it. */
  grip: ["M5 9.500h14M5 14.500h14"],
  // For whoever works at a roastery (apps/roasters).
  flame: [
    "M12 3.500c.6 3.200 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.300 2-4.300.3 1.500 1 2.300 1.800 2.600C10.500 9 10.700 6 12 3.500z",
  ],
  scale: ["M4 19.500h16l-1.500-8h-13z", "M12 11.500V8", { circle: [12, 6, 2.2] }, "M9.500 16h5"],
  printer: [
    "M7 9V4h10v5M7 17H5a1.500 1.500 0 0 1-1.500-1.500v-5A1.500 1.500 0 0 1 5 9h14a1.500 1.500 0 0 1 1.500 1.500v5A1.500 1.500 0 0 1 19 17h-2",
    "M7 14h10v6H7z",
  ],
  tag: ["M4 12.500V5.500A1.500 1.500 0 0 1 5.500 4h7l7.500 7.500-8 8z", { circle: [8.7, 8.7, 1.2] }],
  scan: [
    "M4 8.500V6a2 2 0 0 1 2-2h2.500M15.500 4H18a2 2 0 0 1 2 2v2.500M20 15.500V18a2 2 0 0 1-2 2h-2.500M8.500 20H6a2 2 0 0 1-2-2v-2.500",
    "M7.500 12h9",
  ],
  chart: ["M5 19V11M10 19V6M15 19v-9M20 19v-5"],
  bean: [
    "M7.200 16.800c-3-3-2.600-8 .7-10.900 3-2.600 7-2.700 9.200-.4s2 6.300-.7 9.200c-2.900 3.200-6.300 5-9.200 2.100z",
    "M8 17c1.500-2.500 1-4.500 3.500-6S16 8.500 16.700 5.800",
  ],
  globe: [
    { circle: [12, 12, 8] },
    "M4 12h16M12 4c2.500 2.500 3.500 5 3.500 8s-1 5.500-3.500 8c-2.500-2.500-3.500-5-3.500-8s1-5.500 3.500-8z",
  ],
  store: [
    "M5 10.500V19h14v-8.500",
    "M4 10l1.500-5h13L20 10a2.700 2.700 0 0 1-5.300 0 2.700 2.700 0 0 1-5.400 0A2.700 2.700 0 0 1 4 10z",
    "M10 19v-4.500h4V19",
  ],
  faceId: [
    "M4 8.500V6a2 2 0 0 1 2-2h2.500M15.500 4H18a2 2 0 0 1 2 2v2.500M20 15.500V18a2 2 0 0 1-2 2h-2.500M8.500 20H6a2 2 0 0 1-2-2v-2.500",
    "M9 9.500v1M15 9.500v1M12 9.500v3.500h-1M9 15.500c1.800 1.300 4.200 1.300 6 0",
  ],
  tablet: [{ rect: [4, 5, 16, 14, 2.2] }, "M11 16.500h2"],
  doc: ["M7 4h7l4 4v12H7z", "M10 12h5M10 15.500h5"],
  dollar: [
    "M12 4v16M16 8c-.6-1.500-2-2.200-4-2.200-2.300 0-4 1-4 3 0 4.200 8.200 2 8.200 6.200 0 2-1.800 3.200-4.200 3.200s-4-1-4.500-2.800",
  ],
} as const satisfies Record<string, readonly Part[]>;
export type IconName = keyof typeof ICONS;

/** Beside a word it says nothing to a screen reader: the word does. */
export function Icon({
  name,
  size = 22,
  color,
  stroke = 1.9,
}: {
  readonly name: IconName;
  readonly size?: number;
  readonly color?: string | undefined;
  readonly stroke?: number;
}) {
  const { c } = useLook();
  const field = useField();
  const ink = color ?? field?.ink ?? c.ink;
  const line = {
    stroke: ink,
    strokeWidth: stroke,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none",
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      {(ICONS[name] as readonly Part[]).map((part) => {
        if (typeof part === "string") return <Path key={part} d={part} {...line} />;
        if ("dots" in part)
          return <Path key={part.dots} d={part.dots} {...line} strokeWidth={stroke + 1.1} />;
        if ("circle" in part) {
          const [cx, cy, r] = part.circle;
          return <Circle key={`${cx} ${cy}`} cx={cx} cy={cy} r={r} {...line} />;
        }
        const [x, y, w, h, round] = part.rect;
        return <Rect key={`${x} ${y}`} x={x} y={y} width={w} height={h} rx={round} {...line} />;
      })}
    </Svg>
  );
}

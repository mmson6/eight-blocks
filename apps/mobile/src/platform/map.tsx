import { useLook } from "@eightblocks/phone/look/look";
import { isIphone } from "@eightblocks/phone/look/os";
import Constants from "expo-constants";
import { Image, type ImageRef } from "expo-image";
import { AppleMaps, GoogleMaps } from "expo-maps";
import { useEffect, useMemo, useState } from "react";
import { useWindowDimensions } from "react-native";
import { DrawnMap } from "./drawn-map";
import type { MapProps, Pin } from "./map.types";

/** Google's map stops the whole app when it finds no key (app.config.ts). */
const hasMap = isIphone || Constants.expoConfig?.extra?.map === true;

/** What stands on the map (scripts/pictures.mjs draws them). A map takes a picture for each and nothing of ours. */
const PICTURES = {
  today: require("../../assets/map/today.png") as number,
  tomorrow: require("../../assets/map/tomorrow.png") as number,
  sun: require("../../assets/map/sun.png") as number,
  mon: require("../../assets/map/mon.png") as number,
  tue: require("../../assets/map/tue.png") as number,
  wed: require("../../assets/map/wed.png") as number,
  thu: require("../../assets/map/thu.png") as number,
  fri: require("../../assets/map/fri.png") as number,
  sat: require("../../assets/map/sat.png") as number,
  later: require("../../assets/map/later.png") as number,
  other: require("../../assets/map/other.png") as number,
  here: require("../../assets/map/here.png") as number,
};
type Name = keyof typeof PICTURES;
type Loaded = Readonly<Record<Name, ImageRef>>;

let once: Promise<Loaded> | null = null;
const loadAll = (): Promise<Loaded> => {
  once ??= Promise.all(
    Object.entries(PICTURES).map(async ([name, file]) => [name, await Image.loadAsync(file)] as const),
  ).then((all) => Object.fromEntries(all) as unknown as Loaded);
  return once;
};
function usePictures(): Loaded | null {
  const [all, setAll] = useState<Loaded | null>(null);
  useEffect(() => {
    loadAll().then(setAll, () => {
      // Without them the map shows its own pins.
      once = null;
    });
  }, []);
  return all;
}
const pictureOf = (p: Pin): Name => {
  if (p.label === null) return "other";
  const word = p.label.toLowerCase();
  return word in PICTURES ? (word as Name) : "later";
};

/** The zoom at which so many miles are as wide as the window. */
function zoomFor(miles: number, width: number, lat: number): number {
  const around = 40_075_016 * Math.cos((lat * Math.PI) / 180);
  return Math.log2((around * width) / (256 * miles * 1609.34));
}

/** The map of the phone: Apple's on an iPhone, Google's on Android. Who takes orders here says the next roast day. */
export const CityMap = (props: MapProps) => (hasMap ? <PhoneMap {...props} /> : <DrawnMap {...props} />);

function PhoneMap({ pins, here, center, miles, onPick, below = 0 }: MapProps) {
  const { dark } = useLook();
  const { width } = useWindowDimensions();
  const pictures = usePictures();
  const camera = useMemo(
    () => ({
      coordinates: { latitude: center.lat, longitude: center.lng },
      zoom: zoomFor(miles, width, center.lat),
    }),
    [center.lat, center.lng, miles, width],
  );
  // Small rings first, so that a day never lies below one.
  const all = [...pins].sort((a, b) => Number(a.label !== null) - Number(b.label !== null));
  const marks = [
    ...all.map((p) => ({
      id: p.slug,
      coordinates: { latitude: p.at.lat, longitude: p.at.lng },
      title: p.name,
      ...(pictures ? { icon: pictures[pictureOf(p)] } : {}),
    })),
    ...(here && pictures
      ? [{ id: "", coordinates: { latitude: here.lat, longitude: here.lng }, icon: pictures.here }]
      : []),
  ];
  const pick = ({ id }: { readonly id?: string }) => onPick?.(id || null);
  const nothing = () => onPick?.(null);

  return isIphone ? (
    <AppleMaps.View
      style={{ flex: 1 }}
      cameraPosition={camera}
      colorScheme={dark ? AppleMaps.MapColorScheme.DARK : AppleMaps.MapColorScheme.LIGHT}
      uiSettings={{ compassEnabled: false, myLocationButtonEnabled: false, scaleBarEnabled: false }}
      annotations={marks}
      onAnnotationClick={pick}
      onMapClick={nothing}
    />
  ) : (
    <GoogleMaps.View
      style={{ flex: 1 }}
      cameraPosition={camera}
      colorScheme={dark ? GoogleMaps.MapColorScheme.DARK : GoogleMaps.MapColorScheme.LIGHT}
      contentPadding={{ bottom: below }}
      uiSettings={{
        compassEnabled: false,
        mapToolbarEnabled: false,
        myLocationButtonEnabled: false,
        zoomControlsEnabled: false,
      }}
      markers={marks.map((m) => ({ ...m, showCallout: false }))}
      onMarkerClick={pick}
      onMapClick={nothing}
    />
  );
}

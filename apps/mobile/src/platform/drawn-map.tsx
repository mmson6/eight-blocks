import { Press } from "@eightblocks/phone/kit/press";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { useState } from "react";
import { View } from "react-native";
import Svg, { G, Path, Rect } from "react-native-svg";
import type { Point } from "../area/miles";
import type { MapProps } from "./map.types";

const MILE_LAT = 69.05;

/**
 * A drawn map for the browser, where the maps of the phones are not, and for an Android phone whose app was made without Google's key. The
 * pins stand where they belong, the streets are only a pattern.
 */
export function DrawnMap({ pins, here, center, miles, picked, onPick, below = 0, label }: MapProps) {
  const { c, dark } = useLook();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const perMile = size.w / miles;
  const placeOf = (p: Point) => ({
    left: size.w / 2 + (p.lng - center.lng) * MILE_LAT * Math.cos((center.lat * Math.PI) / 180) * perMile,
    top: (size.h - below) / 2 - (p.lat - center.lat) * MILE_LAT * perMile,
  });
  const land = dark
    ? { ground: "#17191B", park: "#1D2620", street: "#26292C", water: "#1B2A38" }
    : { ground: "#F1EEE8", park: "#E1E8DB", street: "#FFFFFF", water: "#D9E6F3" };
  return (
    <View
      testID="map"
      style={{ flex: 1, overflow: "hidden", backgroundColor: land.ground }}
      onLayout={({ nativeEvent: { layout } }) => setSize({ w: layout.width, h: layout.height })}
    >
      <Press label="Map" onPress={() => onPick?.(null)} style={{ position: "absolute", inset: 0 }}>
        <Svg width="100%" height="100%" viewBox="0 0 402 874" preserveAspectRatio="xMidYMid slice">
          <Rect width="402" height="874" fill={land.ground} />
          <Path d="M32 489q40-44 80 0v105H32zM209 105h52v87h-52z" fill={land.park} />
          <G stroke={land.street} strokeWidth="4" fill="none">
            {[22, 131, 240, 350, 459, 568, 678, 787].map((y, i) => (
              <Path key={y} d={`M-20 ${y}H346`} strokeWidth={i % 3 === 0 ? 9 : 4} />
            ))}
            {[16, 66, 116, 167, 217, 267, 318, 368].map((x, i) => (
              <Path key={x} d={`M${x}-20V894`} strokeWidth={i % 3 === 1 ? 9 : 4} />
            ))}
            <Path d="M-20 44L322 891" strokeWidth="12" />
          </G>
          <Path
            d="M113-10C133 175 153 262 177 393S209 656 201 884"
            stroke={land.water}
            strokeWidth="12"
            fill="none"
          />
          <Path d="M350-10C334 175 362 315 346 481S374 743 358 884H412V-10z" fill={land.water} />
        </Svg>
      </Press>
      {size.w > 0
        ? pins.map((p) =>
            p.label === null ? (
              <View key={p.slug} style={{ position: "absolute", ...placeOf(p.at) }}>
                <Press
                  label={p.name}
                  onPress={() => onPick?.(p.slug)}
                  style={{ padding: 10, margin: -17, alignItems: "center" }}
                >
                  <View
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 7,
                      borderWidth: 3,
                      borderColor: c.soft,
                      backgroundColor: c.page,
                    }}
                  />
                </Press>
              </View>
            ) : null,
          )
        : null}
      {size.w > 0 && here ? (
        <View style={{ position: "absolute", ...placeOf(here) }} pointerEvents="none">
          <View
            style={{
              width: 22,
              height: 22,
              margin: -11,
              borderRadius: 11,
              borderWidth: 4,
              borderColor: "#FFFFFF",
              backgroundColor: "#2F6FB5",
              boxShadow: "0px 0px 0px 7px rgba(47,111,181,0.18)",
            }}
          />
        </View>
      ) : null}
      {size.w > 0
        ? pins.map((p) =>
            p.label === null ? null : (
              <View
                key={p.slug}
                testID="pin"
                style={{
                  position: "absolute",
                  ...placeOf(p.at),
                  alignItems: "center",
                  transform: [{ translateX: "-50%" }, { translateY: "-100%" }],
                }}
              >
                <Press
                  label={`${p.name}, ${p.label}`}
                  onPress={() => onPick?.(p.slug)}
                  style={{
                    minHeight: 40,
                    paddingHorizontal: 13,
                    borderRadius: 22,
                    justifyContent: "center",
                    backgroundColor: picked === p.slug ? c.ink : "#2F6FB5",
                    boxShadow: "0px 3px 10px rgba(20,24,28,0.22)",
                  }}
                >
                  <T k="note" w={600} color={picked === p.slug ? c.page : "#FFFFFF"} lines={1}>
                    {p.label}
                  </T>
                </Press>
                <View style={{ width: 2, height: 8, backgroundColor: "#2F6FB5" }} />
              </View>
            ),
          )
        : null}
      {label && size.w > 0 ? (
        <View
          style={{
            position: "absolute",
            left: "50%",
            bottom: 24,
            transform: [{ translateX: "-50%" }],
            minHeight: 40,
            paddingHorizontal: 13,
            borderRadius: 22,
            justifyContent: "center",
            backgroundColor: "#2F6FB5",
          }}
        >
          <T k="note" w={600} color="#FFFFFF">
            {label}
          </T>
        </View>
      ) : null}
    </View>
  );
}

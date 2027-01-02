#!/usr/bin/env bash
# look-at-swift.sh [folder of an app]: does our own Swift fit together? On a Mac with Xcode, in a minute. It builds nothing, and in the place of
# Expo stands a file with only the names that we use (scripts/swift). The build finds the rest.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$(cd "${1:-$here/..}" && pwd)"
out="$(mktemp -d)"
sdk="$(xcrun --sdk iphonesimulator --show-sdk-path)"
from="$(sed -nE 's/.*deploymentTarget: "([0-9.]+)".*/\1/p' "$app/app.config.ts" | head -1)"
flags=(-sdk "$sdk" -target "arm64-apple-ios${from:-18.0}-simulator" -swift-version 5 -parse-as-library -I "$out")
for one in ExpoModulesCore React Expo ExpoNotifications; do
  xcrun swiftc -emit-module -module-name "$one" -o "$out/$one.swiftmodule" "${flags[@]}" "$here/swift/$one.swift" || exit 1
done
status=0
for module in "$here"/../../../packages/phone/ios "$app"/modules/*/ios; do
  [ -d "$module" ] || continue
  name="$(basename "$module"/*.podspec .podspec)"
  echo "== $name"
  xcrun swiftc -emit-module -module-name "$name" -o "$out/$name.swiftmodule" "${flags[@]}" "$module"/*.swift || status=1
  xcrun swiftc -typecheck -module-name "$name" "${flags[@]}" "$module"/*.swift || status=1
  # In the app itself Expo imports each of them like this. A file of ours that says only "import" does not fit beside it.
  echo "internal import $name" >> "$out/ExpoImports.swift"
done
if ls "$app"/siri/*.swift > /dev/null 2>&1; then
  echo "== siri"
  xcrun swiftc -typecheck -module-name App "${flags[@]}" "$out/ExpoImports.swift" "$app"/siri/*.swift || status=1
fi
exit $status

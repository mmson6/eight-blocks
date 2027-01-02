#!/usr/bin/env bash
# new-code.sh <android|iphone> <the app that is there>: puts our TypeScript of today into an app that was built before. That takes two minutes
# and not half an hour. Only for a simulated phone: the parts in Swift and Kotlin stay as they were (.github/workflows/native.yml).
# Stand in the folder of the app.
set -euo pipefail
what="$1"
app="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
bundle() {
  pnpm exec expo export:embed --platform "$1" --dev false --minify true --bytecode true --reset-cache \
    --entry-file "$(node -p "require('./package.json').main")" --bundle-output "$2" --assets-dest "$3"
}
if [ "$what" = iphone ]; then
  bundle ios "$app/main.jsbundle" "$app"
  exit 0
fi
new="$(mktemp -d)"
mkdir -p "$new/assets" "$new/res"
bundle android "$new/assets/index.android.bundle" "$new/res"
tools="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)"
# It lies there as it is, because the phone reads it from its place.
(cd "$new" && zip -q -d "$app" assets/index.android.bundle 'META-INF/*' && zip -q -0 "$app" assets/index.android.bundle)
"$tools/zipalign" -f -p 4 "$app" "$new/app.apk"
[ -f "$new/key" ] || keytool -genkeypair -keystore "$new/key" -storepass android -keypass android -alias key -keyalg RSA -validity 9999 \
  -dname "CN=Only for a simulated phone" > /dev/null 2>&1
"$tools/apksigner" sign --ks "$new/key" --ks-pass pass:android "$new/app.apk"
mv "$new/app.apk" "$app"

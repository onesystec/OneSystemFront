#!/bin/bash
# Builds the signed bundle (.aab) that is uploaded to Google Play. The version is the one in android/version.properties:
# Play refuses a versionCode it already has, so raise it there before uploading a new one.
#
#   scripts/play-bundle.sh            OneTrack
#   scripts/play-bundle.sh onesystec  OneSystec
set -euo pipefail

APP="${1:-onetrack}"
case "$APP" in
  onetrack) TASK="bundleOnetrackRelease"; FILE="OneTrack"; ID="com.onesystec.onetrack" ;;
  onesystec) TASK="bundleOnesystecRelease"; FILE="OneSystec"; ID="com.onesystec.app" ;;
  *) echo "app must be onetrack or onesystec" >&2; exit 1 ;;
esac

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
# Play's upload key, kept outside the repository. Not the key of android/keystore.properties, which signs the website APKs.
KEYS="${PLAY_KEYSTORE_PROPS:-$HOME/OneSystec-backups/play-upload.properties}"
[ -f "$KEYS" ] || { echo "$KEYS is missing: Play needs a bundle signed with the upload key" >&2; exit 1; }
[ -f android/app/google-services.json ] || { echo "android/app/google-services.json is missing (push notifications would not work)" >&2; exit 1; }
grep -q "\"$ID\"" android/app/google-services.json || { echo "$ID is not in android/app/google-services.json: add it as an Android app in Firebase and replace the file" >&2; exit 1; }

export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"

npm run build
npx cap sync android
(cd android && ./gradlew "$TASK" -PonetrackId=com.onesystec.onetrack -PkeystoreProps="$KEYS" --no-daemon)

AAB="android/app/build/outputs/bundle/${APP}Release/app-${APP}-release.aab"
[ -f "$AAB" ] || { echo "the bundle was not produced" >&2; exit 1; }
if unzip -Z1 "$AAB" | grep -q '\.apk$'; then
  echo "an .apk ended up inside the bundle: do not upload it" >&2
  exit 1
fi
"$JAVA_HOME/bin/jarsigner" -verify "$AAB" >/dev/null
mkdir -p "$ROOT/../play-store"
cp "$AAB" "$ROOT/../play-store/$FILE.aab"
echo "Ready: $(cd "$ROOT/.." && pwd)/play-store/$FILE.aab"

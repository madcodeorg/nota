#!/usr/bin/env bash
# Prepare two debug APKs, two independently signed live releases and an isolated localhost HTTPS origin.
set -euo pipefail
umask 077
root=$(git rev-parse --show-toplevel)
cd "$root"
app="$root/packages/frontend/apps/android"
qa="${RUNNER_TEMP:?}/nota-ota-qa"
mkdir -p "$qa/site"
export BUILD_TYPE=stable NOTA_MOBILE_UPDATE_CHANNEL=preview
export NOTA_MOBILE_UPDATE_FEED_URL='https://127.0.0.1:18765/feed.json'
openssl genrsa -traditional -out "$qa/bundle-key.pem" 2048 2>/dev/null
NOTA_MOBILE_UPDATE_PUBLIC_KEY=$(openssl rsa -in "$qa/bundle-key.pem" -RSAPublicKey_out 2>/dev/null)
export NOTA_MOBILE_UPDATE_PUBLIC_KEY

# Trust this runner's TLS certificate only in its temporary betaDebug build, only for the test origin.
# The localhost-only certificate outlives the seven-day fixture retention window.
openssl req -x509 -newkey rsa:2048 -nodes -days 8 -subj '/CN=127.0.0.1' \
  -addext 'subjectAltName=IP:127.0.0.1' -keyout "$qa/server.key" -out "$qa/server.crt" 2>/dev/null
testSource="$app/App/app/src/betaDebug"
test ! -e "$testSource"
mkdir -p "$testSource/res/raw" "$testSource/res/xml"
trap 'rm -r -- "$testSource"' EXIT
cp "$qa/server.crt" "$testSource/res/raw/ota_test_ca.pem"
cat > "$testSource/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:networkSecurityConfig="@xml/ota_test_network" />
</manifest>
XML
cat > "$testSource/res/xml/ota_test_network.xml" <<'XML'
<network-security-config>
  <domain-config>
    <domain>127.0.0.1</domain>
    <trust-anchors><certificates src="@raw/ota_test_ca" /></trust-anchors>
  </domain-config>
</network-security-config>
XML

web() {
  export NOTA_MOBILE_BUILD=$1 NOTA_MOBILE_UPDATE_SEQUENCE=$2 VERSION_NAME="1.0.$1"
  yarn nota @nota/android build
}

for build in 101 102; do
  web "$build" 0
  yarn --cwd "$app" cap sync android
  (cd "$app/App" && ./gradlew :app:assembleBetaDebug :app:assembleBetaDebugAndroidTest --no-daemon)
  cp "$app"/App/app/build/outputs/apk/beta/debug/*.apk "$qa/beta-$build.apk"
  cp "$app"/App/app/build/outputs/apk/androidTest/beta/debug/*.apk "$qa/test-$build.apk"
done

# Feed activation is controlled by the runner, allowing native and live upgrades to be tested separately.
publish() {
  node scripts/mobile-updates.mjs --dist "$app/dist" --native-version "$VERSION_NAME" \
    --native-url 'https://127.0.0.1:18765/nota-beta-102.apk' --key "$qa/bundle-key.pem" "$@"
}
publish --initial --out "$qa/native"
web 102 1
publish --previous "$qa/native/feed.json" --out "$qa/good"
web 102 2
# Valid bundle signed by the test signer whose entry page deliberately never signals app readiness.
printf '%s\n' '<!doctype html><meta charset="utf-8"><p id="ota-unready">Unready editor fixture</p>' > "$app/dist/index.html"
publish --previous "$qa/good/feed.json" --out "$qa/broken"
cp "$qa"/{good,broken}/*.zip "$qa/site/"

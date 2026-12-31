#!/usr/bin/env bash
set -euo pipefail
qa="${RUNNER_TEMP:?}/nota-ota-qa"
reports="$RUNNER_TEMP/nota-ota-reports"
mkdir -p "$reports"
cd "$(git rev-parse --show-toplevel)"
test_class='app.nota.pro.UpdateAcceptanceTest'
runner='app.nota.pro.beta.test/androidx.test.runner.AndroidJUnitRunner'
trap 'timeout 15s adb logcat -d -v threadtime > "$reports/final-logcat.txt" 2>&1 || true; if [[ -n "${server_pid:-}" ]]; then kill "$server_pid" || true; fi' EXIT
origin() {
  python3 packages/frontend/apps/android/ota-qa/serve.py "$qa" >> "$reports/https-log.txt" 2>&1 &
  server_pid=$!
  curl --cacert "$qa/server.crt" --fail --silent --retry 10 --retry-connrefused \
    --retry-delay 1 https://127.0.0.1:18765/feed.json --output /dev/null
}
instrument() {
  local method=$1 pattern=$2 status=0
  shift 2
  timeout 15s adb logcat -c
  timeout --kill-after=10s 6m adb shell am instrument -w "$@" 2>&1 | tee "$reports/$method.txt" || status=$?
  timeout 15s adb logcat -d -v threadtime > "$reports/$method-logcat.txt" 2>&1 || true
  if (( status == 0 )) && grep -Eq "$pattern" "$reports/$method.txt"; then
    return 0
  fi
  echo "Instrumentation did not pass ($method, command exit $status)" | tee -a "$reports/$method.txt"
  timeout 15s adb shell dumpsys activity lastanr > "$reports/$method-anr.txt" 2>&1 || true
  timeout 15s adb shell dumpsys window windows > "$reports/$method-windows.txt" 2>&1 || true
  return 1
}
test_method() {
  local method=$1
  instrument "$method" '^OK \(1 test\)[[:space:]]*$' -e class "$test_class#$method" "$runner"
}
ln -f "$qa/beta-102.apk" "$qa/site/nota-beta-102.apk"
# The Google APIs image provides ARM translation. Its boot-time Play Services
# font provider can ANR and kill every dependent WebView during a local test.
adb shell pm disable-user --user 0 com.google.android.gms
adb shell settings put global hide_error_dialogs 1
adb shell wm dismiss-keyguard
adb shell cmd package compile -f -m speed com.google.android.webview
timeout 3m adb shell am wait-for-broadcast-idle
if [[ ${NOTA_QA_RELEASE_SMOKE:-false} == true ]]; then
  release_dir="$RUNNER_TEMP/nota-beta"
  release_apks=("$release_dir"/*-unsigned.apk)
  test "${#release_apks[@]}" -eq 1
  stamp="$release_dir/nota-mobile-update.json"
  unzip -p "${release_apks[0]}" assets/public/nota-mobile-update.json | cmp - "$stamp"
  build=$(jq -er 'select(.sequence == 0 and .channel == "preview" and .appId == "app.nota.pro.beta") | .nativeBuild' "$stamp")
  # The optimized app and its instrumentation must share a signer. Gradle owns
  # the debug key on the build host; use a disposable key on this test host.
  signer=$(find "${ANDROID_HOME:-$ANDROID_SDK_ROOT}/build-tools" -name apksigner -type f | sort -V | tail -n 1)
  keytool -genkeypair -keystore "$qa/smoke.p12" -storetype PKCS12 -storepass android \
    -alias smoke -keyalg RSA -keysize 2048 -validity 8 -dname 'CN=Local OTA smoke'
  sign_args=(sign --ks "$qa/smoke.p12" --ks-key-alias smoke --ks-pass pass:android)
  "$signer" "${sign_args[@]}" --out "$qa/release-smoke.apk" "${release_apks[0]}"
  "$signer" "${sign_args[@]}" --out "$qa/release-smoke-test.apk" "$qa/test-102.apk"
  "$signer" verify "$qa/release-smoke.apk"
  "$signer" verify "$qa/release-smoke-test.apk"
  adb install "$qa/release-smoke.apk"
  adb install -t "$qa/release-smoke-test.apk"
  adb shell cmd package compile -f -m speed app.nota.pro.beta
  instrument release-smoke '^INSTRUMENTATION_RESULT: releaseSmoke=passed[[:space:]]*$' \
    -e build "$build" app.nota.pro.beta.test/app.nota.pro.ReleaseSmoke
  adb uninstall app.nota.pro.beta.test
  adb uninstall app.nota.pro.beta
fi
cp "$qa/native/feed.json" "$qa/site/feed.json"
origin
adb reverse tcp:18765 tcp:18765
# The distributed APK includes the arm64 Rust/SQLite bridge. This Google APIs image runs it through ARM translation.
adb shell getprop ro.product.cpu.abilist | tee "$reports/emulator-abis.txt"
grep -q 'arm64-v8a' "$reports/emulator-abis.txt"
unzip -Z1 "$qa/beta-102.apk" | grep -Fx 'lib/arm64-v8a/libnota_mobile_native.so' > "$reports/apk-abi.txt"
adb install "$qa/beta-101.apk"
adb install -t "$qa/test-101.apk"
adb shell cmd package compile -f -m speed app.nota.pro.beta
timeout 3m adb shell am wait-for-broadcast-idle
test_method saveNoteAndFindNativeUpgrade

# The -r install must preserve the previous sandbox and requires the same signing identity.
adb install -r "$qa/beta-102.apk"
adb install -r -t "$qa/test-102.apk"
cp "$qa/good/feed.json" "$qa/site/feed.json"
test_method upgradePreservesNoteAndInstallsLiveEditor

kill "$server_pid"
wait "$server_pid" || true
unset server_pid
adb reverse --remove tcp:18765
# Both checks start from the accepted editor in the same workspace. Collect the
# rollback result even when the separate offline instrumentation process fails.
result=0
test_method reopenLiveEditorOffline || result=1

cp "$qa/broken/feed.json" "$qa/site/feed.json"
origin
adb reverse tcp:18765 tcp:18765
test_method failedEditorRollsBackAndPreservesNote || result=1
exit "$result"

#!/usr/bin/env bash
set -eEuvx

function error_help()
{
    ERROR_MSG="It looks like something went wrong building the Universal Binary."
    echo "error: ${ERROR_MSG}"
}
trap error_help ERR

# XCode tries to be helpful and overwrites the PATH. Reset that.
PATH="$(bash -l -c 'echo $PATH')"

# Resolve cargo binary: prefer ~/.cargo/bin, then PATH, then rustup
CARGO=""
if [ -x "$HOME/.cargo/bin/cargo" ]; then
  CARGO="$HOME/.cargo/bin/cargo"
elif command -v cargo &>/dev/null; then
  CARGO="$(command -v cargo)"
elif command -v rustup &>/dev/null; then
  CARGO="$(rustup which cargo 2>/dev/null)" || true
fi
if [ -z "$CARGO" ] || [ ! -x "$CARGO" ]; then
  echo "error: cargo not found. Install Rust via https://rustup.rs" >&2
  exit 1
fi
# Ensure rustc and other toolchain binaries are on PATH
export PATH="$(dirname "$CARGO"):$PATH"

# Ensure IPHONEOS_DEPLOYMENT_TARGET is set for Rust/cc crate builds
export IPHONEOS_DEPLOYMENT_TARGET="${IPHONEOS_DEPLOYMENT_TARGET:-16.5}"

# This should be invoked from inside xcode, not manually
if [[ "${#}" -ne 3 ]]
then
    echo "Usage (note: only call inside xcode!):"
    echo "path/to/build-scripts/xc-universal-binary.sh <FFI_TARGET> <SRC_ROOT_PATH> <buildvariant>"
    exit 1
fi
# what to pass to cargo build -p, e.g. logins_ffi
FFI_TARGET=${1}
# path to source code root
SRC_ROOT=${2}
# buildvariant from our xcconfigs
BUILDVARIANT=$(echo "${3}" | tr '[:upper:]' '[:lower:]')

# Cargo's dev profile writes its artifacts to the debug directory.
PROFILE=release
ARTIFACT_DIR=release
if [[ "$BUILDVARIANT" == "debug" ]]; then
  PROFILE=dev
  ARTIFACT_DIR=debug
fi

IS_SIMULATOR=0
if [ "${LLVM_TARGET_TRIPLE_SUFFIX-}" = "-simulator" ]; then
  IS_SIMULATOR=1
fi

LIBRARIES=()
for arch in $ARCHS; do
  case "$arch" in
    x86_64)
      if [ $IS_SIMULATOR -eq 0 ]; then
        echo "Building for x86_64, but not a simulator build. What's going on?" >&2
        exit 2
      fi

      # Intel iOS simulator
      export CFLAGS_x86_64_apple_ios="-target x86_64-apple-ios"
      TARGET=x86_64-apple-ios
      ;;

    arm64)
      if [ $IS_SIMULATOR -eq 0 ]; then
        # Hardware iOS targets
        TARGET=aarch64-apple-ios
      else
        # M1 iOS simulator
        TARGET=aarch64-apple-ios-sim
      fi
      ;;
    *)
      echo "Unsupported iOS architecture: $arch" >&2
      exit 2
      ;;
  esac
  "$CARGO" rustc -p "$FFI_TARGET" --lib --crate-type staticlib --profile "$PROFILE" --target "$TARGET" --features use-as-lib
  LIBRARIES+=("$SRC_ROOT/../../../target/$TARGET/$ARTIFACT_DIR/lib${FFI_TARGET}.a")
done

LIBRARY="$SRCROOT/lib${FFI_TARGET}.a"
if [[ ${#LIBRARIES[@]} -eq 1 ]]; then
  cp "${LIBRARIES[0]}" "$LIBRARY"
else
  xcrun lipo -create "${LIBRARIES[@]}" -output "$LIBRARY"
fi

# UniFFI reads the same interface from any one architecture.
"$CARGO" run -p "$FFI_TARGET" --features use-as-lib --bin uniffi-bindgen generate \
  --library "${LIBRARIES[0]}" --language swift --no-format --out-dir "$SRCROOT/App/uniffi"

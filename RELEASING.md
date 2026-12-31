# Releasing Nota

## Beta first, then stable

Develop in the private repo and export only reviewed source to public `beta`.
Never move or delete an existing `v*` tag or replace published installers.

1. Bump workspace versions and add short user-facing notes to `CHANGELOG.md`.
2. Land the reviewed changes on public `beta`; `CI passed` must be green.
3. Build `v0.1.14-beta.1` from that commit. Every beta builds **all supported
   desktop packages**, not just one platform. Fix problems in a new beta version.
4. Install/test the beta, including an update to the next beta on real devices.
5. Promote tested code through a `beta` -> `main` PR, then build `v0.1.14`.
   All builds upload into a **draft** first. Beta is published only after all eight
   packages and three feeds are verified against their uploaded sizes/digests;
   stable remains a draft for installation acceptance.
6. Install the draft and check its embedded version, local data and updater before
   publishing with `gh release edit v0.1.14 -R madcodeorg/nota --draft=false --latest`.

Examples are versions, not instructions to reuse an already published tag.

## Start a release

Push a semantic tag from the tested branch:

```sh
git tag v0.1.14-beta.1
git push origin v0.1.14-beta.1
```

Alternatively, dispatch from `beta` with an **explicit** version:

```sh
gh workflow run release.yml -R madcodeorg/nota --ref beta \
  -f version=0.1.14-beta.1
```

The workflow creates the tag at the exact built commit. A tagged dispatch uses
its tag version. Branch dispatch without a version fails rather than inventing a
date-based canary. Stable branch dispatch is permitted only from `main`.
Existing published versions or tags pointing at another commit fail preflight
and are checked again immediately before release writing. Stable also requires
a published beta of that version with an equivalent source tree, allowing only
explicit release-metadata differences (including squash promotion).
Release runs are serialized without cancelling an active publisher.

## Required packages and checks

Every beta and stable release requires:

- macOS arm64: **DMG and ZIP** (the updater downloads the ZIP).
- Windows x64: **NSIS EXE, Squirrel EXE and portable ZIP**.
- Linux x64: **AppImage, Debian DEB and ZIP**.

All three platform jobs and shared typecheck/unit tests must succeed before
aggregation. The feed generator rejects missing/empty packages and hashing
errors before publishing any manifests. A failed platform never advances a
partial beta/stable release. Flatpak remains a separate local target; there are
no RPM/Pacman or additional CPU-architecture release jobs.

Linux CI builds on Ubuntu 22.04/GCC11 and checks packaged ELF requirements
(GLIBC <= 2.35 / GLIBCXX <= 3.4.30 with current libstdc++ security updates).
It launches ZIP, extraction-mode AppImage and an installed Debian package under
Xvfb; Debian installation/removal and metainfo cleanup are blocking checks.
macOS and Windows must launch the packaged app successfully before release.
Headless startup checks do not prove live recording, models, user-data recovery,
permissions or real update installation. Those remain device acceptance tests.

## Update behavior

All normal packaged builds check automatically at startup and every 30 minutes,
with throttled checks on focus. An old saved auto-check preference cannot disable
these checks. Development builds and explicit `NOTA_DISABLE_AUTO_UPDATE=1` test
profiles can remain offline. Checks do not block opening notes.

- **Stable** reads `/updates/stable/latest{,-mac,-linux}.yml`.
- **Beta** reads `/updates/beta/latest{,-mac,-linux}.yml`.
- The default `latest` filename stays inside the chosen channel directory;
  setting the SDK's channel to `beta` would request different filenames.
- Beta and stable remain separate products/profiles. No implicit cross-channel
  migration or downgrade is enabled.
- Downloads are opt-in by default; restart/install is explicit, never automatic
  on app quit.
- macOS installed apps, positively detected Windows NSIS installs and writable
  Linux AppImages use their native update paths.
- Debian, ZIP/portable, Squirrel and readonly/mounted app layouts still **check
  and notify**, but offer the exact release downloads for user-managed installation.
  They do not invoke privileged package commands or silently migrate to NSIS.
- Microsoft Store installs check/notify but open the Store's update surface;
  the app does not replace the Store installation.

The Site workflow publishes independent per-platform feeds after publication,
retaining usable older platform feeds for historical partial releases. It never
puts a canary into beta/stable feeds. macOS feed eligibility requires a ZIP.
For thenota.app on S3 and CloudFront, also run the private deployment's
`publish-site` operation after publishing a release. Verify the live download
catalog and all three channel feeds against the published version.

Legacy `2026.*-canary.*` versions are not renamed or offered as stable/beta.
Their version sorts above `0.x`; install the normal beta manually once to leave
that legacy channel. Never globally enable downgrades to work around this.

## Mobile updates

Google Play and the App Store deliver native releases and changes to features
or functionality. Use Play closed testing and TestFlight for store candidates.
Compatible UI fixes can ship as signed web bundles for that exact native build.
Nota checks after the workspace opens and on return to the foreground after
30 minutes. It queues a verified fix for the next background transition.
If the new workspace fails to open within 30 seconds, the updater restores
the last working bundle. About shows the installed app version.

### Store shells

Set `BUILD_TYPE=stable`, `NOTA_MOBILE_UPDATE_CHANNEL=stable`,
`NOTA_MOBILE_UPDATE_SEQUENCE=0` and `NOTA_MOBILE_BUILD` to the native build
number. Set `NOTA_MOBILE_UPDATE_FEED_URL` to a separate permanent HTTPS URL
for each platform and `NOTA_MOBILE_UPDATE_PUBLIC_KEY` to the OTA signer's
public RSA PEM. Keep `NOTA_ANDROID_PRIVATE_REPO` unset. Set
`GOOGLE_AUTH_BROKER_URL` for Drive. A build without OTA configuration
needs a new native release to enable updates.

For Android, set `VERSION_NAME` and increment `NOTA_MOBILE_BUILD`. Run
`yarn nota @nota/android build`, then `yarn --cwd packages/frontend/apps/android cap sync android`
before `:app:bundleStableRelease` to replace any preview assets and plugins.
For iOS, update the Xcode marketing version and build number, build
`@nota/ios`, sync the iOS shell and archive it in Xcode. For TestFlight,
choose a build number above the latest upload before building web assets.
Fastlane uses the build number in the copied update stamp during archive and export.

### Android closed testing

1. In Play Console, select the dedicated **Nota Android closed testers**
   email list for the `app.nota.pro` [closed testing track](https://support.google.com/googleplay/android-developer/answer/9845334).
   Upload the signed stable AAB to that track.
2. Update the [signup script](scripts/create-android-tester-form.gs) in the
   existing Workspace Apps Script project. For initial setup, enable the Admin
   SDK Directory advanced service and run `createAndroidTesterForm`. Publish
   the form with **Restricted** responder access for the owner alone and
   enable **Accepting responses**.
3. Set the script property `testerAccess` to `emailList`. Deploy a new version
   of the existing web app running as the owner. Allow anyone to submit.
   Keep the project and its settings private. Add confirmed addresses from
   the private form to the Play list, then email those testers the published
   **Join on the web** link once access is available.
4. The [former signup page](public/testers/index.html) currently shows iOS
   availability. To reopen registration, restore the form and its `testers.js`
   reference, update the privacy notice and site tests, and set
   `data-signup-url` to the deployed `/exec` URL. Deploy the site route before
   publishing the page. Test with an external Google Play account through email
   confirmation, list access and installation. Only the final Play opt-in
   counts toward testing requirements.

Play rejected the Workspace group for this developer account. Only switch to
group enrollment after Play accepts the group and the signup and privacy
pages describe membership. Set `testerGroup` to the group address and
`playOptInUrl` to the published track's verified package URL, then remove
`testerAccess`. Restrict membership changes and member visibility to managers.

### Android preview APKs

For Android preview, distribute **Nota Beta** (`app.nota.pro.beta`) with a
durable APK signing key. The earlier CI debug apps use other IDs and temporary
keys. Keep them installed with their existing notes. Future Beta APKs must
use the same application ID and signing key and increase the version code.
Keep a backed-up APK keystore and a separate RSA OTA signing key of at least
2048 bits in the release environment. The device needs only the OTA public key.

For a private Android beta, set `NOTA_ANDROID_PRIVATE_REPO=owner/repository`
when building the native preview. Mobile CI sets this for private repositories.
Keep the preview identity, signing key and sequence zero. Settings → Updates →
View releases opens GitHub in the tester's browser. Testers need repository
access and install each signed APK in place. These builds skip feed checks.

Keep the same feed URL for every build on the channel. Official Android
previews use the Nota Drive broker. For a custom deployment, set
`GOOGLE_AUTH_BROKER_URL` to your own broker to enable Drive.
Sequence zero marks the editor shipped in the native binary.

```sh
export NOTA_MOBILE_UPDATE_CHANNEL=preview
export NOTA_MOBILE_UPDATE_FEED_URL=https://thenota.app/updates/mobile/preview/android.json
export NOTA_MOBILE_UPDATE_PUBLIC_KEY="$(cat "$OTA_PUBLIC_KEY_FILE")"
export NOTA_MOBILE_BUILD=101 NOTA_MOBILE_UPDATE_SEQUENCE=0 VERSION_NAME=1.0.0
BUILD_TYPE=stable yarn nota @nota/android build
yarn --cwd packages/frontend/apps/android sync
(cd packages/frontend/apps/android/App && ./gradlew :app:assembleBetaRelease)
```

For Gradle APK signing, supply `NOTA_ANDROID_KEYSTORE_PATH`,
`NOTA_ANDROID_KEYSTORE_PASSWORD`, `NOTA_ANDROID_KEYSTORE_ALIAS`, and
`NOTA_ANDROID_KEYSTORE_ALIAS_PASSWORD` from the release environment. Check the
final APK with `apksigner verify --print-certs` against the enrolled certificate.

### Stage a signed UI update

Skip this section for private GitHub APKs. For store builds set
`NATIVE_URL` to `https://play.google.com/store/apps/details?id=app.nota.pro`
or the app's exact `https://apps.apple.com/…/id…` listing. Use the installed
marketing version for `VERSION_NAME`. For a feed-based Android preview,
use a versioned HTTPS APK URL. The example uses the Android web build.
For iOS, use `packages/frontend/apps/ios/dist` and the iOS feed.

For a live fix, keep the installed native build number, increase
`NOTA_MOBILE_UPDATE_SEQUENCE` and rebuild the web app. For native changes,
increment `NOTA_MOBILE_BUILD`, reset the sequence to zero and build the new
signed native app. The packager reads the generated
`dist/nota-mobile-update.json`, checks the signing key against its public key
pin, and uses the official Capgo CLI to prepare signed, encrypted live bundles.

```sh
node scripts/mobile-updates.mjs \
  --dist packages/frontend/apps/android/dist \
  --native-version "$VERSION_NAME" --native-url "$NATIVE_URL" \
  --key "$OTA_PRIVATE_KEY_FILE" --out ./mobile-release-101-1 \
  --previous ./current-feed.json
```

Use `--initial` for the first publication to an empty feed. For later releases,
fetch the current signed feed from the configured URL for `--previous`. Supply
a new output directory. For offline packaging, `--cli` accepts the path to an
installed `@capgo/cli@8.128.0/dist/index.js`. By default live ZIPs are resolved
beside the feed. `--asset-base https://cdn.example.com/mobile/` selects a
separate asset directory.

Upload any ZIP and any preview APK first, verify the uploaded bytes,
then place `feed.json` at the exact baked feed URL. Keep versioned asset URLs
immutable. Serialize publication or replace the feed conditionally against the
previous ETag so a slower publisher cannot replace a newer release. Serve the
feed with revalidation and allow the mobile WebView origins to read it. The
packaging command only stages files locally. Publish stable feeds separately
for each platform. Routine website uploads preserve existing mobile feeds.

The private AWS Android preview publisher handles only
`https://thenota.app/updates/mobile/preview/android.json`. Feed-based
previews require publicly downloadable APK and ZIP URLs. For the GitHub
Pages fallback only, place the same signed preview file at
`public/updates/mobile/preview/android.json` in the publication snapshot.

For each store candidate, create a note and serve a compatible signed UI fix.
Verify that it downloads automatically, background the app, then reopen the
note offline. Serve a test bundle that never acknowledges readiness and
confirm the previous editor can still open the same note after rollback.

Mobile CI with `verify_updates` checks iOS registration and exercises manual
downloads, rollback and in-place APK upgrades on Android Beta.
Select `build_beta` to smoke-test a new release candidate,
or set `smoke_beta_run` to the run that produced the existing candidate. The
emulator uses a temporary signer for its test copy.
To repeat device checks against those same compiled APKs and signed bundles,
set `fixtures_run` to their originating Mobile CI run. Rebuild the fixtures
when the app or its native instrumentation changes.

## Signing and caching

macOS uses the existing signing/notarization path. Windows is unsigned unless
`WINDOWS_SIGNING=true` and the signing runner/certificate are configured, so
SmartScreen warnings remain. Linux packages are not package-signed; provenance
and manifest hashes do not establish OS/package-manager signature trust.

Use unpaid standard runners and the existing main-branch `Warm caches` workflow
for Rust, speech helpers and installs. Tag runs can restore only their own or
main caches. Do not rename release jobs: installation keys include job IDs.
Linux native/helper keys isolate the Ubuntu/compiler baseline. Tag-scoped caches
are removed after publishing so they do not crowd the shared 10 GB cache budget.

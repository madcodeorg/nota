# Building Nota

Run commands from the repository root unless stated otherwise. For desktop packaging, also read [Building the desktop app](building-desktop-client-app.md). For the local AI service, see [Local AI backend](developing-ai-backend.md).

## Prerequisites

- Node.js `22.22.1`, pinned in [`.nvmrc`](../.nvmrc).
- Yarn `4.12.0`, pinned in [`package.json`](../package.json) and [`.yarnrc.yml`](../.yarnrc.yml).
- Rust `1.93.1`, pinned in [`rust-toolchain.toml`](../rust-toolchain.toml). Install [rustup](https://rustup.rs); it selects the pinned toolchain in this directory.
- A C/C++ build toolchain for native modules. Desktop ASR helpers also require CMake and platform development tools. macOS builds use Xcode command-line tools; building the optional Apple SpeechAnalyzer helper needs a compatible full Xcode/macOS SDK as documented in the desktop guide.
- [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) for the AI shell-search integration tests and optional local shell-search tool. Install it with `brew install ripgrep` on macOS or `sudo apt-get install ripgrep` on Ubuntu. The app's workspace search does not require it.

On Windows, enable [Developer Mode](https://learn.microsoft.com/en-us/windows/apps/get-started/enable-your-device-for-development) and Git symbolic-link support before cloning. The workspace uses symbolic links. Native compilation also needs the Visual Studio C++ toolchain.

## Clone and install

```sh
git clone https://github.com/madcodeorg/nota.git
cd nota
# Select Node 22.22.1 with your preferred version manager.
corepack enable
yarn install
```

Do not copy another developer's `.nota`, application-data directories, credentials, or build outputs into a source checkout. Model downloads and user settings are local runtime data.

## Build the native module

```sh
yarn nota @nota/native build
```

This builds the complete `nota_native` NAPI module, including workspace storage and indexing. A media-capture-only addon does not replace it. The build preserves the maintained `packages/frontend/native/index.js` and `index.d.ts`; generated declarations go to ignored `index.generated.d.ts`. When changing a Rust interface, deliberately update the maintained declarations to match.

## Development

For the web UI:

```sh
yarn dev --package @nota/web
```

For the frontend with the local AI service:

```sh
yarn dev:ai
```

For desktop development, see the [Electron development steps](building-desktop-client-app.md#development). `yarn dev` without a package selector opens a package prompt.

Local models are configured through Settings or the AI service's documented local configuration. Hosted providers are optional and use user-owned credentials. A basic source checkout does not include AI model weights.

## Optional feature counts

Source builds have no reporting destination by default. The [privacy notice](PRIVACY.md#optional-feature-counts) explains the per-device switch. The [app](../packages/frontend/track/src/usage.ts), [standalone receiver](../scripts/usage-reports.mjs) and [hosted receiver](../scripts/usage-lambda.mjs) use the same [feature list](../packages/frontend/track/src/usage-schema.ts). Both receivers use the same [request validation](../scripts/usage-request.mjs).

Run the standalone receiver with Node 22.22.1. In a second terminal, run the report command to read the daily UTC totals from the same SQLite file.

```sh
node scripts/usage-reports.mjs serve /path/to/usage.sqlite
node scripts/usage-reports.mjs report /path/to/usage.sqlite
```

The receiver listens on 127.0.0.1 at port 8787 or `PORT`. For local development, set `NOTA_USAGE_REPORT_URL=http://127.0.0.1:8787/v1/usage` when starting the client. For release builds, set the build environment variable or GitHub repository variable `NOTA_USAGE_REPORT_URL` to `https://<your-host>/v1/usage`. Use the same destination when building the desktop renderer and main process. Changing the receiver requires a new opt-in.

Proxy only POST and OPTIONS for this path over HTTPS. Disable request logging there and apply rate limits. Reports are unauthenticated, so totals are approximate. Keep the database outside the web root. The receiver has no HTTP read endpoint.

An example report after two note creations and one import follows.

```json
{ "platform": "android", "counts": { "note_created": 2, "import_completed": 1 } }
```

Each count is capped at 100 per batch. Failed uploads are dropped. When changing the fields or actions collected, update the notice and bump the consent key in `usage.ts` so people can decide again.

## Validation

Use the smallest test that covers your change first. Root scripts are declared in [`package.json`](../package.json):

```sh
yarn test
yarn typecheck
yarn lint
```

For the local web end-to-end suite, install the required Playwright browser and run the existing package script:

```sh
yarn exec playwright install chromium
yarn workspace @nota-test/nota-local e2e
```

The end-to-end configuration starts the web development server and can reuse an existing local server. Running a command successfully in development does not validate the contents, signatures, or first-launch behavior of a packaged installer.

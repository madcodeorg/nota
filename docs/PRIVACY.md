# Nota privacy policy

Updated December 24, 2026.

This page describes the current source implementation. A release's build configuration and enabled integrations affect its network behavior; read the release notes for the installer you use.

## Local workspace and AI

Workspace documents, attachments, meeting recordings, transcripts, and derived search data are stored locally. Local AI settings and downloaded models also use local application data. Hosted-provider API keys entered in AI Settings are persisted in a local settings file; this is not a claim that every setting is protected by the operating-system keychain.

Local inference processes data on your device. Initial managed-model downloads contact the upstream host, generally Hugging Face, which receives ordinary download-request information such as your IP address. Model files and local AI settings remain separate from a public source checkout.

When you explicitly choose a hosted AI provider, the app sends the prompt and relevant context to that provider using your API key. Depending on the operation, context can include selected document text, workspace search results, meeting transcripts, or image-generation inputs. That provider's retention and privacy terms apply. A missing local model does not automatically select a hosted provider merely because a key is saved.

## Recording

Recording uses operating-system permissions for microphone and system audio. Saved meeting output belongs to your local workspace. Optional Apple Speech features use Apple's framework and its platform capabilities; availability depends on the release and OS.

## Optional Nota Cloud Sync

You can write notes, save local page versions and export a backup without an account. Sync also propagates edits and deletions. A local version stays on the device, so keep a separate backup before resetting it.

When you enable Nota Cloud, the app encrypts document updates, snapshots and attachment contents on your device. It uploads ciphertext and wrapped encryption keys. The sync service can see account details, workspace and document identifiers, device and app version information, connection times, update order, encrypted file sizes and quota usage. The default allowance is 1 GiB with a 10 MiB limit per encrypted attachment. If you select Google Drive for encrypted attachments, the app writes those files to your Google account.

When you create a Nota Cloud account, we store your email address and the time you accepted this Privacy Policy. We also store your display name if you provide one. For Google sign-in, the sync server exchanges the sign-in code with Google to verify your identity and stores your Google account identifier, name and profile picture URL when available. Signing in to Nota Cloud does not grant access to Drive or Calendar.

For email sign-in, your device derives a login credential from your password. The server stores a salted hash of that credential and hashes of session tokens. We use Microsoft Azure Communication Services for account verification, password resets, account deletion codes, welcome messages and new sign-in alerts. Microsoft receives your email address and the message content.

To recognize new sign-ins, Nota saves a random identifier for each app installation or browser profile. The server stores a hash specific to your account. Clearing local app data or using a new browser profile can trigger a sign-in alert. Deleting your account removes these identifiers from the active database.

With account unlock, signing in to the same Nota account by email or Google lets a new device open your synced notes, including after a password reset. Nota Cloud manages a key that can decrypt your synced content. New accounts use this feature where available.

Older private vaults keep their existing protection until you enable account unlock on an unlocked device. A password reset alone cannot open a private vault. Keep your original password, sync passphrase or recovery key safe, or pair with an unlocked device.

### Delete your Nota Cloud account and data

To request deletion without the app, email [privacy@madcode.ai](mailto:privacy@madcode.ai?subject=Delete%20my%20Nota%20Cloud%20account) from your account email address and ask us to delete your Nota Cloud account and synced data. Keep your password and verification codes private.

On Android, open Settings, tap your profile, then choose Advanced and Delete account. Request a deletion code, enter the code from your email in Nota and choose Permanently delete account.

Cloud account deletion removes the active account and its synced data. Local copies, exports and files in your own Drive remain under your control. We keep database backups for seven days. When attachment recovery is enabled, encrypted copies of deleted attachments are eligible for permanent deletion after seven days. Our storage provider may take additional time to remove them.

## Optional Google connection

The separate Google connection lets you choose Drive sync and Calendar features. New encrypted Drive workspaces require a recovery code to unlock on another device. An existing unencrypted Drive workspace retains its original format. Choosing encrypted sync for a new copy does not erase or encrypt older copies. Review Google's consent screen for the permissions requested by your build.

- `openid`, `email`, and `profile` identify the connected account and display its basic profile, including account identifier, email address, name, and profile picture when supplied by Google.
- `https://www.googleapis.com/auth/drive.appdata` reads and writes Nota workspace documents, attachments, and other synced workspace data in Google Drive's app-specific `appDataFolder`. It does not grant access to your ordinary Drive files. Workspace content sent to Drive remains in your Google account.
- `https://www.googleapis.com/auth/calendar.readonly` lists readable calendars and reads events from calendars you select for Nota's meeting workflow. Data can include calendar names and event identifiers, titles, descriptions, locations, start/end times, meeting links, attendee email addresses, display names and response status, and organizer details. Nota does not use this permission to change events.

Nota does not request Gmail mailbox access. Signing in with a Gmail address does not allow Nota to read your email.

### Google data handling and security

For the standard Drive and Calendar connection, the desktop app exchanges the sign-in authorization code and refreshes access tokens directly with Google. Access and refresh tokens, basic account-profile information, and Calendar and Drive responses go between your device and Google's APIs. These permissions are separate from a Nota Cloud account.

For Drive and Calendar, the source also supports an optional OAuth broker that a build can enable with the `GOOGLE_AUTH_BROKER_URL` setting; if you run a build configured that way, that broker handles the tokens, so review who operates it.

Supported desktop builds persist the Google session using Electron's operating-system-backed encryption. The app refuses to persist the session if encryption is unavailable or uses the unprotected `basic_text` fallback. This protection applies to the Google session; it is not a claim that every local setting or hosted-provider key uses a keychain.

Google can receive operational metadata, such as IP addresses, request times, and error information, and maintains its own logs. Google's policies govern that processing.

### Who receives Google user data

Google receives account authorization requests and the Calendar and Drive API requests needed for the features you enable. Drive sync sends your workspace content to Google Drive in your own account. Nota's operator does not receive a central copy of your Google account profile, calendars, or synced workspace through the standard desktop connection.

Local AI processes its inputs on your device. Downloading a model does not send your prompts, Google Calendar data, or workspace contents to the model's author or download host. If you configure a separate local model server, that server receives the inputs; a remotely hosted endpoint is not on-device processing.

When you choose hosted AI and ask it to work with Google-derived workspace or meeting content, the selected service receives the prompt and relevant context. This can include document text, search results, meeting details, transcripts, and derived summaries. The source supports these optional recipients; availability depends on your installed release and configuration:

- Direct AI services: OpenAI (API and the separate ChatGPT account connection), Anthropic, Google Gemini, Alibaba, Baseten, Cerebras, Cohere, DeepInfra, DeepSeek, Fireworks AI, Groq, Hugging Face Inference Providers, MiniMax, Mistral AI, Moonshot AI, Perplexity, Together AI, xAI, and Z.AI.
- Cloud AI services: Microsoft Azure OpenAI, Amazon Bedrock, Anthropic on AWS, and Google Vertex AI, including its Gemini, Anthropic Claude, Model Garden, and xAI adapters. The selected deployment, region, model, and service terms determine the processing route.
- Model gateways: OpenRouter and Vercel AI Gateway. A gateway receives the request and can forward it to the model provider or hosting provider selected by the model ID and the gateway's routing configuration. Hosted inference platforms can also use downstream model hosts under their service terms. These services are additional recipients, not a claim that every listed service receives every request.
- Custom connections: the operator of any OpenAI-compatible or Open Responses endpoint you configure, and any downstream services that operator uses. Open Responses is an API format, not a single service provider.

Hosted connections use your own API credentials, cloud account, or eligible ChatGPT account. Nota does not supply a shared paid AI plan or select a universal Free, Pro, or Enterprise tier. Your account and the selected route determine the plan, retention, and training settings. Nota cannot inspect or certify every account's dashboard settings or downstream gateway route. A request's storage setting is not a guarantee of zero retention or exclusion from training.

Configured external tools and MCP servers can receive the inputs sent to them during an AI task, including Google-derived content included in those inputs. The server operator and its downstream services are recipients. Exporting or sharing content also discloses it to the destination you select. Nota does not send Google authorization tokens to an AI provider as model context.

Google-derived content must not be sent to a service that uses it to train generalized AI or machine-learning models. Use on-device processing when the chosen service's terms and settings do not establish the required restriction. The current source does not automatically identify every Google-derived passage or enforce provider-specific training settings; the recipient disclosures here are not a claim that all configurable integrations have been approved by Google.

### Google API Limited Use

Nota's use and transfer to any other app of information received from Google APIs will adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements. Google Workspace API data, including Calendar data, is also subject to the [Google Workspace API User Data and Developer Policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy).

Google user data is used to provide the Google connection, user-owned Drive sync, and Calendar meeting features you choose. Nota does not sell Google user data, use it for advertising, or use it to train generalized AI or machine-learning models. Nota does not operate a model-training pipeline.

If you choose hosted AI for workspace or meeting content, including content you brought in through a Google feature, relevant context may be sent to the chosen provider to fulfill your request. Transfers of Google-derived content for a user-requested feature remain subject to Limited Use: that content must not be used for advertising or to train generalized AI or machine-learning models. Choosing a hosted provider does not waive these restrictions. Integrations processing this data must use terms and settings that meet Google's requirements. The chosen provider's retention and processing terms also apply. This policy states Nota's obligations; it does not certify an independent provider or every user-configured integration.

Human access to Google user data is limited to cases permitted by the Limited Use requirements: your affirmative permission to access specific data, a necessary security or abuse investigation, compliance with applicable law, or internal operations using aggregated and de-identified data.

### Disconnecting, revoking access, and deleting copies

Disconnecting Google in Nota clears the local Google session. It does not revoke Google's authorization grant or delete synced workspace data and backups. To stop future Google access, also remove Nota's access from [your Google account's third-party connections](https://myaccount.google.com/connections).

You control retained local workspace content, exports, backups, and the app data in your Google account. Delete copies you no longer want from the relevant device or service. Revoking authorization prevents further authorized access; it does not automatically erase content already saved locally, exported, or retained by another service.

## Android testing

When you sign up for Android testing, we use Google Apps Script to send a confirmation link to your Google Play email. If you confirm, we record the address in a private Google Form and use it to manage our Google Play tester list and send your invitation. To ask us to remove your signup, email [privacy@madcode.ai](mailto:privacy@madcode.ai).

## Update checks

The desktop app checks for new versions by downloading a small update file from thenota.app, which is hosted on GitHub Pages. With automatic checks on, the app checks at startup and at most every 30 minutes when its window comes to the front; you can also check from the Help menu. Each check reveals ordinary request information, such as your IP address, operating system, and the update channel requested. Updates download only when you choose to install one, from the location listed in the update file, such as GitHub Releases. GitHub's privacy terms apply to those requests.

## AI web reading

The AI assistant's web-reading tool is on by default. When the model you chose decides to read a public web page, Nota fetches that page from your device, so the site receives your IP address and an ordinary page request. The page text is then sent to that model as context. To turn the tool off, set `NOTA_AI_WEB_CRAWL_TOOL_ENABLED=false`.

## Link previews

When you add a link to a note, the desktop app fetches that public page directly from your device to build a preview card. For X (Twitter) post links, it asks api.fxtwitter.com, a third-party service, for the post's details; that service receives the post link and your IP address. Images in previews and notes load directly from the sites that host them. Nota does not route these requests through its own server.

## Other integrations

Configured MCP servers, external links, and some export operations can also make network requests. Only enable integrations you intend to use. Data sent to an external tool or service is subject to that service's behavior and terms.

## Optional feature counts

**Share feature counts** is off by default on each device. In builds that support reporting, open Settings → About → **What’s shared** to see the destination and counts. Signing in or enabling sync leaves this choice up to you.

If you opt in, Nota sends your platform (desktop, Android, iOS or web) and counts of notes created, notes opened from search, AI chat replies, meeting recordings started, imports and exports. Reports exclude note content, searches, prompts, audio, files, email addresses, account IDs and device IDs.

Nota batches counts in memory for up to a minute or until the app goes into the background. Turning sharing off discards unsent counts. The receiver sees ordinary network information such as your IP address in transit. It stores only daily totals by platform and feature, which remain until the operator deletes them. Those totals cannot be traced back to an account to remove individual contributions.

Inspect the [feature list](../packages/frontend/track/src/usage-schema.ts), [sender](../packages/frontend/track/src/usage.ts), [request validation](../scripts/usage-request.mjs), [hosted receiver](../scripts/usage-lambda.mjs) and [self-hosting instructions](BUILDING.md#optional-feature-counts).

## Diagnostics

The installed Nota apps do not send crash or error reports. Local work does not require a connection to Nota Cloud.

When you use Nota Cloud, our servers may send limited failure reports to Sentry to help us detect outages and email delivery problems. Each report contains a predefined failure category, severity, time, event identifier and server environment. These reports exclude your email address, device identifiers, request contents, notes, files, passwords and encryption keys.

The app can write local logs for failures and troubleshooting. Logs and screenshots may contain paths, document titles, or error context; inspect them before sharing. Do not submit API keys, authorization tokens, recordings, or personal workspace content in public issues.

## Your data and copies

You control your local workspace and optional exports/backups. Retention depends on the data and backups you keep, OS storage, and any services you explicitly use. Removing the app does not necessarily remove application data, exported files, or remote backups.

## Contact

For privacy questions or requests, email [privacy@madcode.ai](mailto:privacy@madcode.ai). For public product questions, use [GitHub Issues](https://github.com/madcodeorg/nota/issues). Do not post sensitive information in public issues, and do not email API keys or authorization tokens.

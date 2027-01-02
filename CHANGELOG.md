# Changelog

All notable changes to Nota are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Installers and release notes are published on [GitHub Releases](https://github.com/madcodeorg/nota/releases).

## 0.1.19

- Ask Nota AI about the note you have open. Answers can cite notes by title, and saved conversations keep your attached notes and files.
- Chat waits for notes attached through a tag or collection to finish loading.
- Retry an interrupted reply without losing the previous answer or creating a duplicate question.
- Local AI handles more tool requests. ChatGPT plan errors now explain how to recover.
- Save a chat to a canvas through the reply you select.

## 0.1.19-beta.3

- Chat waits for saved note content before reading an attached note, tag, or collection.
- AI Playground restores saved conversations when you use Nota without signing in.

## 0.1.19-beta.2

- Retry interrupted AI replies without losing the previous answer or duplicating your question.
- Ask about the open note, see note titles in citations, and keep attached notes and files in saved chats.
- PDF support loads when you attach a PDF.
- Local AI handles more tool requests, and ChatGPT plan errors explain how to recover.
- Save a conversation to a canvas through the reply you selected.

## 0.1.18

- Sign in to Nota Sync with Apple, Google, or email to open your synced workspaces on another device. You can still use local notes offline.
- Nota checks for missed edits after reconnecting and hides the previous account’s workspaces when you switch accounts.
- Full Backup checks that all attachments are present before saving a workspace.
- Organize notes with nested pages, breadcrumbs, and collapsible lists. Use Find and Replace to edit repeated text across a page.

## 0.1.18-beta.13

- Fixed a bug that immediately closed the provider and model menus in AI & Models settings.

## 0.1.18-beta.12

- Switching accounts now hides the previous account’s cached workspaces, including when you reopen a saved link.
- Nota Cloud checks for edits from other devices after reconnecting. Full Backup checks that every attachment is present before saving.

## 0.1.18-beta.11

- Nota Cloud checks for missed notes after an interrupted sync. File uploads retry when cloud space becomes available.
- Full Backup now checks for missing attachments before saving a workspace.
- Choose whether to share feature counts in Settings → About Nota. Reporting is off by default and excludes note contents, account IDs and device IDs.

## 0.1.18-beta.2

- Android Beta now opens Google sign-in in a browser authentication tab and accepts the return link for both Nota and Google Drive. Closing the tab lets you retry right away.

## 0.1.18-beta.1

- Email and Google sign-in now share one Nota profile on desktop and mobile. Connect Google Drive separately from Backup & Sync.
- Open your Nota Cloud workspaces from the mobile workspace picker.
- Open notes, switch workspaces and search faster on desktop and mobile.

## 0.1.17

- Nested sub-pages and breadcrumbs: add sub-pages from the sidebar or page menu, drag pages onto pages to nest them, and navigate with header breadcrumbs.
- Custom covers and page styling: pick from gallery presets, upload an image, link a cover URL, reposition covers, and switch between Sans, Serif, Mono, Small text and Full width in the page menu.
- Toggle lists and Table of Contents: create collapsible toggle lists with `/toggle` or `>> `, and insert clickable heading jump-links with `/toc`.
- Find & Replace: expand Replace inside Find (`Cmd/Ctrl+F`) with case-sensitive matching (`Aa`), Replace and Replace All.
- Databases: Date ranges and timestamps (End date and Include time), Last Edited Time, workspace-wide two-way Relations, a visual Formula Editor with live preview and property/function chips, Calendar Month/Week switching with drag-across-days, and Gallery card sizing and cover fit.
- Sidebar polish: fixed text briefly overlapping the collapsed icon rail while opening or closing the sidebar.
- Light theme sidebar and window frame: Light mode now applies to the sidebar, icon rail, and tab bar instead of keeping them dark.

## 0.1.17-beta.2

- Nested sub-pages and breadcrumbs: add sub-pages from the sidebar or page menu, drag pages onto pages to nest them, and navigate with header breadcrumbs.
- Custom covers and page styling: pick from gallery presets, upload an image, link a cover URL, reposition covers, and switch between Sans, Serif, Mono, Small text and Full width in the page menu.
- Toggle lists and Table of Contents: create collapsible toggle lists with `/toggle` or `>> `, and insert clickable heading jump-links with `/toc`.
- Find & Replace: expand Replace inside Find (`Cmd/Ctrl+F`) with case-sensitive matching (`Aa`), Replace and Replace All.
- Databases: Date ranges and timestamps (End date and Include time), Last Edited Time, workspace-wide two-way Relations, a visual Formula Editor with live preview and property/function chips, Calendar Month/Week switching with drag-across-days, and Gallery card sizing and cover fit.
- Sidebar polish: fixed text briefly overlapping the collapsed icon rail while opening or closing the sidebar.
- Light theme sidebar and window frame: Light mode now applies to the sidebar, icon rail, and tab bar instead of keeping them dark.

## 0.1.17-beta.1

- Nested sub-pages and breadcrumbs: add sub-pages from the sidebar or page menu, drag pages onto pages to nest them, and navigate with header breadcrumbs.
- Custom covers and page styling: pick from gallery presets, upload an image, link a cover URL, reposition covers, and switch between Sans, Serif, Mono, Small text and Full width in the page menu.
- Toggle lists and Table of Contents: create collapsible toggle lists with `/toggle` or `>> `, and insert clickable heading jump-links with `/toc`.
- Find & Replace: expand Replace inside Find (`Cmd/Ctrl+F`) with case-sensitive matching (`Aa`), Replace and Replace All.
- Databases: Date ranges and timestamps (End date and Include time), Last Edited Time, workspace-wide two-way Relations, a visual Formula Editor with live preview and property/function chips, Calendar Month/Week switching with drag-across-days, and Gallery card sizing and cover fit.
- Sidebar polish: fixed text briefly overlapping the collapsed icon rail while opening or closing the sidebar.

## 0.1.16

- Tasks: add tasks straight from the Tasks page with a due date, and switch to a board with To do, In progress and Done columns.
- Reminders: "Remind me" on any page, or `/remind` on a block, with desktop notifications and a summary of reminders missed while Nota was closed.
- Comments now work in local and Google Drive workspaces: comment on text, reply, edit, resolve and jump to the commented text.
- Columns: place blocks side by side in 2, 3 or 4 resizable columns with `/columns`.
- Databases get a Status property with To do, In progress and Complete groups that work with the board view, filters and sorting.
- Meetings: more accurate transcription, model and language settings before a meeting, and an optional full pass after it with a larger model.
- Linux: meeting recording from system audio, more reliable meetings, working neural search and smaller packages.
- The collapsed sidebar's hover panel no longer shows a stray line next to the icon rail.

## 0.1.16-beta.1

- Tasks: add tasks straight from the Tasks page with a due date, and switch to a board with To do, In progress and Done columns.
- Reminders: "Remind me" on any page, or `/remind` on a block, with desktop notifications and a summary of reminders missed while Nota was closed.
- Comments now work in local and Google Drive workspaces: comment on text, reply, edit, resolve and jump to the commented text.
- Columns: place blocks side by side in 2, 3 or 4 resizable columns with `/columns`.
- Databases get a Status property with To do, In progress and Complete groups that work with the board view, filters and sorting.
- Meetings: more accurate transcription, model and language settings before a meeting, and an optional full pass after it with a larger model.
- Linux: meeting recording from system audio, more reliable meetings, working neural search and smaller packages.
- The collapsed sidebar's hover panel no longer shows a stray line next to the icon rail.

## 0.1.15-beta.1

- Tasks: add tasks straight from the Tasks page with a due date, and switch to a board with To do, In progress and Done columns.
- Reminders: "Remind me" on any page, or `/remind` on a block, with desktop notifications and a summary of reminders missed while Nota was closed.
- Comments now work in local and Google Drive workspaces: comment on text, reply, edit, resolve and jump to the commented text.
- Columns: place blocks side by side in 2, 3 or 4 resizable columns with `/columns`.
- Databases get a Status property with To do, In progress and Complete groups that work with the board view, filters and sorting.
- Meetings: more accurate transcription, model and language settings before a meeting, and an optional full pass after it with a larger model.
- Linux: meeting recording from system audio, more reliable meetings, working neural search and smaller packages.
- The collapsed sidebar's hover panel no longer shows a stray line next to the icon rail.

## 0.1.14

- Linux x64 installers join the macOS and Windows desktop packages.
- Desktop packages check for updates at startup and every 30 minutes. Portable and system-managed installations offer clear manual update downloads.
- Beta and stable releases require a complete set of desktop packages before publication.

## 0.1.14-beta.1

- Linux x64 installers join the macOS and Windows beta packages.
- Desktop packages check for updates at startup and every 30 minutes. Portable and system-managed installations offer clear manual update downloads.
- Beta and stable releases require a complete set of desktop packages before publication.

## 0.1.13

- Behind-the-scenes improvements to how Nota is built and checked before release. Nothing changes in how the app works.

## 0.1.12

- New Graphite Coral theme with an accent color picker.
- Smoother split view and sidebar menus.
- The AI assistant stays responsive while it searches your notes and saves its data.

## 0.1.11

- Updated the desktop runtime, HTML sanitizer, and network dependencies with the latest security fixes.

## 0.1.9

- Graph view: see how your notes link together and jump to any note from the map.
- Tasks view with due dates and daily reminders, plus a daily brief in your journal with due tasks and meeting notes.
- Quick capture from anywhere into today's journal.
- Save a web page as a note from its URL.
- Extract text from images and PDFs into your note (macOS).
- Connect MCP servers to the AI assistant from Integrations.
- The AI assistant can now list your tasks and note links, add to your journal, check off tasks and save web pages as notes (each change asks for approval and can be undone). AI edits now respect locked pages.
- Import from Obsidian, Notion and Bear, and copy any note as Markdown.
- Lock a page against accidental edits, focus mode, and word count with reading time.
- Unlinked mentions and related notes under each page, and a simpler sidebar.
- Many editor fixes for tables, kanban, code blocks, LaTeX and edgeless mode.

## 0.1.8

- Nota now runs on Windows (x64). The installer is not signed yet, so Windows shows a SmartScreen warning the first time you open it.
- Sign in with ChatGPT or use your own AI provider, with simpler AI settings.
- The AI assistant decides what to do from your request, writes its own replies after acting, and can move notes to the trash (undoable).
- Open a larger AI chat with the current note as context, and get faster, more accurate workspace search.
- More reliable Google Drive sync and backups, plus a Drive maintenance tool in storage settings.
- Note and meeting covers with art from The Met, a full-width note header, and cover thumbnails in All Notes.
- An update button in the desktop header when a new version is ready.
- Removed leftover cloud services and crash reporting. Link previews now load directly on your device.
- Smoother trackpad pinch zoom and safer web page reading in the AI assistant.

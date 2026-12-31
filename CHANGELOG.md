# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.8.0] - 2026-12-31

No notable changes.

## [0.7.0] - 2026-12-30

### Added

- **Types that are links.** Give one of your types a `url`, and it shows next to the others with a small arrow and takes visitors to your own page or form. Your page can take the click over with the cancelable `arghbox:link` event, and mobile apps get a `link` message with the type. See `docs/configuration.md`, "Your own types".

### Changed

- The size budget of the dialog script is now 25 KB gzipped (was 24 KB).

## [0.7.0] - 2026-12-30

### Added

- **43 new languages.** Besides English, the widget now speaks Arabic, Azerbaijani, Bengali, Bulgarian, Chinese (Simplified and Traditional), Croatian, Czech, Danish, Dutch, Estonian, Filipino, Finnish, French, German, Greek, Hebrew, Hindi, Hungarian, Indonesian, Italian, Japanese, Korean, Latvian, Lithuanian, Malay, Norwegian, Persian, Polish, Portuguese (Portugal and Brazil), Romanian, Russian, Serbian (Cyrillic and Latin), Slovak, Slovenian, Spanish, Swedish, Thai, Turkish, Ukrainian and Vietnamese. It picks the language of your page, or the one in `data-lang`. See `docs/translations.md`.
- **Right to left.** In Arabic, Hebrew and Persian the dialog is mirrored, and text from visitors and from you keeps its own direction.
- **A QR code button next to every ntfy topic on the admin page.** Before, the setup steps had only a Copy button, so you had to send the new topic to your phone yourself. Now click **QR code** and scan it.
- **Language changes without a reload.** When your page changes `<html lang>`, the tab label follows at once and the dialog the next time it opens.

### Changed

- A vote button is as wide as the longer of its two words, so long words fit and a vote moves nothing.
- The size budgets are now 5 KB gzipped for the loader (was 4 KB) and 24 KB for the dialog script (was 23 KB).

## [0.6.0] - 2026-12-25

### Added

- **What's new.** Tell visitors what changed: put a `changelog.json` next to `config.php` and the dialog gets a "What's new" tab with your notes per version, marked New, Improved or Fixed. Texts can be in several languages and may hold links, written as `[Calendar](https://example.com/calendar)`. A version without a `date` is a draft that only you see, so a deploy script can date it when it goes live. Without the file nothing changes. Link to the tab with `#arghbox-news`, `ArghBox.open({ view: 'news' })` or `app.html?view=news`. The API has a new `changelog` action, `list` says whether there are notes, the health check tells the owner when the file is broken, and the installer never touches it. See `docs/configuration.md`, "What's new". On nginx or OpenLiteSpeed with `config.php` inside `arghbox/`, add `changelog\.json` to your deny rule first (`docs/install.md`), so nobody can download your drafts.

### Changed

- The arrow keys move through the dialog's tabs one at a time, and Home and End go to the first and last one.

### Fixed

- The texts of your own entry types follow the page's language, also when the dialog itself has no translation for it. Before, a Polish page got the English text even when you had written a Polish one.
- A line break or a tab in such a text no longer glues two words together.

## [0.5.0] - 2026-12-23

### Changed

- **A new icon that reads as help.** The Feedback tab, the "Powered by ArghBox" credit, the admin page, the favicons and the logo now show a split tile: "?" on one half, "!" on the other. It says "ask or tell us" without a label and does not get mixed up with a site's own help or FAQ icon. On the tab it is white, straight on your accent colour.
- `docs/configuration.md` has the icon as a one-colour SVG for your own header. It takes your text colour and works on light and dark pages.

## [0.4.0] - 2026-12-07

### Changed

- **Notification setup steps on the admin page.** The dashboard's Notifications card has a "How to set it up" section (open while nothing is set up) with the steps for ntfy, Discord, Slack, Telegram, Google Chat, email and webhooks, and where the URL goes in `config.php`. It makes up a random ntfy topic for you with the `notify` line ready to copy, and gives the daily summary lines with your time zone. Before, the card only linked to the guide on GitHub.
- **Your ntfy topic, ready to subscribe to, with a QR code.** Under an ntfy target, the card now shows the owner a QR code: scan it with the phone's camera and it opens a page with an **Open in the ntfy app** button on Android, which subscribes for you under the name "<your site> feedback", and the topic with a Copy button on an iPhone. The page needs no sign-in, and the topic travels in the link's fragment, so it never reaches your server or its logs. The card also gives the topic (and server, when it is not ntfy.sh) to type in by hand, the app links and a link that opens it in a browser. The QR encoder is a new file, `admin/qr.js`, with no dependencies. Only the owner sees it: `admin.stats` returns `subscribe: {server, topic}` for ntfy targets to the owner only, never to the triage or read token, and never a token or password. Everywhere else targets stay masked.

## [0.3.0] - 2026-12-06

### Added

- **Your own entry types.** A new `types` setting in `config.php` lists what visitors can send. The default is still idea, bug and question; add your own (for a map site: "Suggest a region", "Report a wrong flag"), drop or reorder the built-ins, or give them new words. Each type can set its button label, form heading, placeholders and Send text, in one language or several. The web dialog, the mobile app page, the admin page, exports, the MCP tools and the triage skill all use the configured types. See `docs/configuration.md`, "Your own types".
- `#arghbox-add-<type>` links (and `app.html?type=<type>`) open the form of any type.
- **Notifications.** Get a ping for each new visitor entry (`notify`), or one summary a day (`notify_daily`, with `notify_daily_hour` and `notify_timezone`). They can go to ntfy (a free push to your phone, no account), Discord, Slack, Telegram, Google Chat, email through PHP `mail()` (`notify_from` sets the sender), or any JSON webhook for n8n, Zapier, Make, Home Assistant or Gotify. An entry hidden by reports pings too. Pings stop after `limits.notify_per_hour` (12) an hour. Nothing is sent until the visitor has their answer, and no cron job is needed: the summary goes out with the first request after its hour. The admin dashboard has a Notifications card with the targets, the last result and a **Send a test** button (`admin.notify_test`). `admin.stats` returns `notify`, and the health check warns about unusable settings. See `docs/notifications.md`.

### Changed

- The dialog script's size budget is 23 KB gzipped (was 22 KB).

## [0.2.0] - 2026-11-21

No notable changes.

## [0.1.2] - 2026-11-20

### Added

- **Live demo on GitHub Pages** (`https://binarybananallc.github.io/ArghBox/`): Contoso Tasks, a made-up site with the real widget, the real admin page (password `demo`) and the mobile app page in a phone, next to the messages a native app receives. Pages runs no PHP, so `demo/backend.js` answers the API in the browser and keeps the box in `localStorage`. `npm run demo` serves the same build locally. The **Demo** workflow publishes it after each release.
- The triage skill is also installed to `.agents/skills/arghbox-triage/`, so Codex loads it by name. Git-ignore it like `.claude/skills/arghbox-triage/` if a build script installs it.

### Changed

- **Plain words in the dialog.** Visitors no longer read "argh" as a word for their post. The list is "Ideas, bugs and questions" ("Suggest an idea, report a bug or ask a question about {site}. No account needed."), its button "Add an idea, bug or question", and "Your arghs" is "Your posts". The add form's heading, placeholders and Send button follow the chosen type: "Suggest an idea" / "Send idea", "Report a bug" / "Send bug report", "Ask a question" / "Send question". The thank-you says "Thanks, we got it." The funny tone keeps only a few small jokes. The API's missing-title message is "Please give it a title."
- **No context line on the form.** "We send along: page /, language en, Chrome on Android, small screen..." is gone; it read like debug output. Entries still record the page, language, browser and system family and screen size: mention it in your privacy policy (`docs/configuration.md`).
- **The robot check sits inside the dialog.** When Cloudflare wants a click, its checkbox shows in the dialog's footer, right above the button that waits for it, instead of floating over the page. The widget is rendered fresh for each challenge and removed afterwards, so nothing stays in your page's DOM (it lives inside `#arghbox-root`, not `body`).
- **The Send button says what is happening:** "Checking you are human..." with a spinner while the check runs, "Tick the box above to send" while Cloudflare waits for the visitor, then "Sending...". The Send report button spins too.
- **Ads and cookie bars no longer cover the dialog.** Anything your page shows above the dialog at the top or bottom of the screen (an anchor ad and its collapse handle, a cookie bar, a chat button) pushes the panel's edge clear of it, so the header, Close and Send stay tappable. Nothing of your page is hidden or changed.
- **Phones on their side** (screens up to 480 px tall) get the full-screen sheet, and the whole sheet scrolls, so the fields keep room next to a keyboard or an ad.
- **Credit:** "Powered by ArghBox" shows the mascot in its own colours. The header-icon snippet in `docs/configuration.md` uses the current mascot.
- A search with no results in the Bugs tab offers "Add it as a new post" as a bug report.
- The dialog script's size budget is 22 KB gzipped (was 21 KB). It still loads only when a visitor opens the box.
- The demo site in `demo/` is now Contoso Tasks (was Pocket Maps). `npm run dev` serves it with the real PHP box as before.
- The feedback form is kinder to an unsent report: when the dialog was closed with a draft on screen, the tab reopens it on the form; Enter in the title moves on to the details instead of sending; Ctrl+Enter (Cmd+Enter) sends; the details box grows with the text.
- Buttons, tabs, chips and choices show hover feedback with a mouse, and the Send button shows a busy cursor while sending.
- `npx arghbox install` needs no flags: it finds the web root (`public`, `public_html`, `static`, `www`, `htdocs`, or `.`) and installs the triage skill by default (`--no-skill` skips it).

### Fixed

- Selecting text in the feedback form with the mouse and letting go outside the dialog no longer closes it. Only a click that starts and ends on the backdrop closes the dialog.
- Esc pressed to cancel an input method (Chinese, Japanese, Korean) no longer closes the dialog.
- The dialog title no longer shows a focus ring when the board opens without a click, as on the mobile app page (`app.html`).

## [0.1.1] - 2026-11-18

### Added

- **Local preview:** on `localhost`, `127.0.0.1` or `*.localhost`, when no ArghBox answers (no server, no PHP, no `config.php`), the dialog shows sample entries and a "Local preview" note instead of an error. Voting and adding work and save nothing, so a site can try its integration before it has a box. `window.ArghBoxConfig = { localPreview: false }` turns it off. See "Test on your computer" in `docs/install.md`.
- **Styling:** hosts can restyle the tab and the dialog with CSS custom properties: `--arghbox-accent`, `--arghbox-bg`, `--arghbox-fg`, `--arghbox-muted`, `--arghbox-card`, `--arghbox-border`, `--arghbox-line` and `--arghbox-font` (`docs/configuration.md`).
- **CORS:** an `allowed_origins` entry ending in `:*` (for example `'http://localhost:*'`) allows that host on any port. `tools/dev.mjs` uses it, so a site's dev server works with the local box whatever port it got.
- **Docs:** how to open the box from your own header icon or About page button, with the logo snippet.

### Changed

- **Look:** the tab shows the ArghBox mark on a cream badge instead of the plain box icon, and the dialog uses the ArghBox palette (warm ink text, cream panels, a night-brown dark theme).
- **Copy:** the list and the add form now say what the box is for and that no account is needed, and the thank-you screen thanks the visitor for helping improve the site.
- **Credit:** "Powered by ArghBox" carries the logo and links to arghbox.com.
- `data-accent` now sets `--arghbox-accent`. A host's own `--accent` variable no longer leaks into the widget.
- The dialog script's size budget is 21 KB gzipped (was 20 KB). The loader stays under 4 KB.

## [0.1.0] - 2026-11-17

The first public version.

### Added

- **Widget:** a Feedback tab (loader under 4 KB gzipped) and a dialog loaded on first intent, with a public list, voting, search, tag filters, statuses, owner comments, an add form with similar-entry suggestions, and "Your arghs". Shadow DOM, light and dark themes, a full-screen sheet on phones, keyboard and screen-reader support, funny and neutral wording, translatable strings, and a JavaScript API with `#arghbox` links.
- **Backend:** a PHP 8.1+ and SQLite API for shared hosting from one folder. Cloudflare Turnstile, hashed IPs and voter keys, rate limits, honeypot, CORS allow-list and an Atom feed. No visitor cookies.
- **Health check** (`api.php?action=health`): version, database location, Turnstile and proxy-header state, and a `warnings` list for the owner. It does not warn that the IP header is ignored when the web server has already put the visitor's address in `REMOTE_ADDR` (LiteSpeed on Hostinger behind Cloudflare).
- **Admin page:** statuses, public comments and private notes, private owner tasks, merge, reject, tags, a full action log with undo, and exports as JSON, CSV and Jira CSV.
- **AI triage:** a Claude Code skill (`arghbox-triage`) that rejects spam, merges duplicates, tags and flags, with checked verdicts applied in one transaction, a confidence gate and whole-run undo. No paid AI calls.
- **MCP server** (`mcp.php`): search, triage and update the box from Claude Code, Cursor and VS Code, with a read-only token and no delete tool.
- **npm package** `arghbox`: `npx arghbox install` copies the server folder and the triage skill into a site (safe to re-run from a `prebuild` script, never touches `config.php` or data), `npx arghbox secrets` makes the tokens, and `import { version } from 'arghbox'` gives the version for the script tag. Published with npm provenance by the release workflow, which also attaches the zips with build provenance attestations to the GitHub Release.
- **Reports and blocks:** visitors can report a published entry (spam, rude or abusive, off topic, other). Three reports from different people (`report_hide_at`) hide it until it is reviewed. The admin page has a Reported list (open reports on published, pending or flagged entries), "Keep it (dismiss reports)" for public entries and "Put it back (dismiss reports)" for hidden ones, a list of blocked authors, Block author and Unblock author. Blocked authors' new posts are rejected quietly (`limits.block_days`). Triage decides reported entries (`keep` or `reject`) and may set `block_author` for clear spam or abuse. The MCP server has `arghbox_dismiss_reports`, `arghbox_block_author` and `arghbox_unblock_author`. New config: `contact_url` (a "Contact" link in the dialog), `report_hide_at`, `limits.reports_per_hour` and `limits.block_days`. Schema version 4.
- **Mobile apps:** `arghbox/app.html` shows the whole board full screen in an app's WebView, with no sign-in, URL parameters, `context.app` (platform and version, shown on the admin page) and a bridge that posts events (open, close, add, vote and link, for external links) to Swift, Kotlin, React Native and Flutter. An opt-in `app_pass` helps WebViews that cannot pass Turnstile. See `docs/mobile.md`, with an App Store guideline 1.2 and Google Play checklist.
- **Tools:** a local dev server with a demo site, secret generation, install and release-zip scripts, a seed loader, a size check, a README screenshot capture, and an owner-only translation script.
- **Docs:** install guide, configuration, triage, MCP, integrations, translations and API reference, plus a trademark policy (`TRADEMARKS.md`).

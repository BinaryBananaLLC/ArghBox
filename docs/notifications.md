# Notifications

Get a ping when a visitor sends something, so new entries never sit unread. It's free, there's nothing to install on the server, and you don't need a cron job.

The short version of this guide is on your admin page: **Dashboard**, **Notifications**, **How to set it up**. It also makes up a random ntfy topic for you, with a **QR code** button that brings it to your phone.

## Pick a service

| You want | Use | Cost |
|---|---|---|
| A push on your phone and computer | [ntfy](#ntfy) | Free, no account |
| A message in your team chat | [Discord](#discord), [Slack](#slack), [Google Chat](#google-chat) | Free |
| A Telegram message | [Telegram](#telegram) | Free |
| An email | [Email](#email) through your host's PHP `mail()` | Free |
| n8n, Zapier, Make, Home Assistant, Gotify, Mattermost or your own code | [Any other URL](#any-other-service-json) gets JSON | Free or the tool's plan |

## Two lists in `config.php`

```php
// A ping for each new entry, right away.
'notify' => ['https://ntfy.sh/arghbox-q7Xk2mP9vR4t'],
// One summary a day: what came in and what waits for you.
'notify_daily' => ['mailto:you@example.com'],
'notify_daily_hour' => 8,                // 0 to 23
'notify_timezone' => 'Europe/Warsaw',    // any PHP time zone; default UTC
```

Each list takes up to 5 targets, and you can mix services. A target is a URL. Use the long form when you need a token or a fixed format:

```php
'notify' => [
    'https://discord.com/api/webhooks/123/abc',
    ['url' => 'https://ntfy.example.com/team', 'token' => 'tk_...'],     // sent as "Authorization: Bearer"
    ['url' => 'https://push.example.com/topic', 'format' => 'ntfy'],     // ntfy, discord, slack, telegram, google_chat, json
],
```

ArghBox recognises the service from the URL: `ntfy.sh` and hosts that start with `ntfy.`, `discord.com/api/webhooks/`, `hooks.slack.com`, `api.telegram.org`, `chat.googleapis.com` and `mailto:`. Any other URL gets [JSON](#any-other-service-json).

When you're done, open the admin page, go to **Dashboard**, then **Notifications**, and click **Send a test**.

## ntfy

[ntfy](https://ntfy.sh) sends push notifications to the ntfy app on Android and iOS, and to any browser. The public server is free and needs no account.

1. Install the ntfy app ([Android](https://play.google.com/store/apps/details?id=io.heckel.ntfy), [F-Droid](https://f-droid.org/packages/io.heckel.ntfy/), [iOS](https://apps.apple.com/app/ntfy/id1625396347)), or open [ntfy.sh/app](https://ntfy.sh/app) in a browser.
2. Make up a long, random topic name. Anyone who knows the name can read your messages, so treat it like a password. This prints one:
   ```
   node -e "console.log('arghbox-' + require('crypto').randomBytes(12).toString('hex'))"
   ```
3. In the app, tap **+** (Subscribe to topic), enter the topic name, and keep the server `ntfy.sh`.
4. In `config.php`: `'notify' => ['https://ntfy.sh/arghbox-your-topic'],`
5. Send a test from the admin page.

Tapping the notification opens your admin page. One topic can serve all your sites, because every message names its site. On your own ntfy server, use its URL. Add `'format' => 'ntfy'` when its host doesn't start with `ntfy.`, and add `'token'` for a protected topic.

## Discord

1. In your Discord server: **Server Settings**, **Integrations**, **Webhooks**, **New Webhook**.
2. Pick the channel, then **Copy Webhook URL**.
3. Add that URL to `notify` or `notify_daily`.

Visitor text can't mention anyone (no `@everyone`), use formatting or hide a link behind other words, and link previews are off.

## Slack

1. Create an app at [api.slack.com/apps](https://api.slack.com/apps) (**From scratch**).
2. Open **Incoming Webhooks**, turn it on, then **Add New Webhook to Workspace** and pick the channel.
3. Copy the URL that starts with `https://hooks.slack.com/services/`.

## Google Chat

Google Chat webhooks need a Google Workspace account. In the space, open **Apps & integrations**, then **Webhooks**, then **Add webhook**. Copy the URL that starts with `https://chat.googleapis.com/v1/spaces/`.

## Telegram

1. In Telegram, message [@BotFather](https://t.me/BotFather), send `/newbot` and keep the token it gives you.
2. Send any message to your new bot, or add the bot to a group.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and find `"chat":{"id":...}`.
4. Use `https://api.telegram.org/bot<TOKEN>/sendMessage?chat_id=<ID>` as the target.

## Email

Use `mailto:you@example.com` as the target. ArghBox sends through your host's PHP `mail()`, so it costs nothing extra. Email suits `notify_daily` best: one message a day.

- Shared hosts cap `mail()`. Hostinger, for example, allows 100 emails a day, which is far more than a daily summary needs.
- Mail sent this way can land in spam. Create a mailbox on your domain in your host's panel, then set it as the sender: `'notify_from' => 'ArghBox <feedback@example.com>'`. Check your spam folder after the first test.
- If your host turns `mail()` off, the health check says so. Use ntfy instead.

## Any other service (JSON)

Any other URL receives a `POST` with `Content-Type: application/json`:

```json
{
  "event": "entry",
  "site": { "name": "Example", "url": "https://example.com" },
  "title": "New bug on Example",
  "message": "Map does not load\nSteps: open the map, zoom in...\nIt waits for your review (or ask your AI to \"empty the ArghBox\").",
  "text": "New bug on Example\nMap does not load\n...\nhttps://example.com/arghbox/admin/#pending",
  "link": "https://example.com/arghbox/admin/#pending",
  "entries": [
    { "id": 12, "type": "bug", "title": "Map does not load", "body": "Steps: ...", "state": "pending",
      "created_at": "2026-12-06T09:14:03Z", "url": null, "admin_url": "https://example.com/arghbox/admin/#pending" }
  ],
  "counts": null,
  "sent_at": "2026-12-06T09:14:04Z"
}
```

- `event` is `entry` (a new entry), `hidden` (reports hid an entry), `digest` (the daily summary) or `test`.
- In a daily summary, `entries` holds up to 10 entries, and `counts` is `{new, by_type, reported_new, pending, flagged, reported}`.
- `text` makes Slack-style receivers work as they are (Mattermost, Rocket.Chat). `title` and `message` fit Gotify (`https://gotify.example.com/message?token=...`).
- In n8n, Zapier or Make, start a flow with their "Webhook" trigger and paste its URL. In Home Assistant, use a webhook trigger.
- The requests aren't signed, so keep the URL secret. Add `'token'` if the receiver checks a bearer token.

## What you get, and when

- **Each new entry** from a visitor sends its type, its title, the first 280 characters of its text and a link to the admin page. Nothing is sent for bots caught by the form checks, blocked authors, your own tasks or the AI's work.
- **An entry hidden by reports** (see `report_hide_at`) sends a ping with a link to the Reported list.
- **At most 12 pings an hour** (`limits.notify_per_hour`). The last one says that pings pause. Nothing is lost: the admin page and the daily summary list everything.
- **The daily summary** arrives after `notify_daily_hour` in `notify_timezone`, but only when something new came in. It gives counts per type, up to 10 titles, and what waits for you (pending, needs you, reported). Counting starts when you add the setting.
- **No cron needed.** ArghBox sends the summary when the first request after that hour reaches it: a visitor opening the box, you on the admin page, or the health check. On a quiet site it can come later. To get it on time, point a free uptime monitor or a cron job at `https://example.com/arghbox/api.php?action=health` once an hour.
- Sending happens after the visitor's answer has gone out, so a slow or broken service never slows the form down.

## Checking that it works

- **Admin page, Notifications card:** shows where messages go (shortened, so the secret parts stay hidden), how the last sending went, and a **Send a test** button. Only the owner can send a test, at most 10 an hour. Signed in as the owner, you also see each ntfy topic in full, with a Copy button and a QR code: scan it with a phone's camera to get a page with an **Open in the ntfy app** button (Android) or the topic to paste (iPhone).
- **Health check:** `api.php?action=health`, called with your token, lists config problems. These include ignored targets, an unknown time zone, a bad `notify_from`, and `mail()` turned off.
- **error.log** in the data folder gets one line per failed sending: `notify: ntfy ntfy.sh/argh… failed: ...`.

## Privacy

A message carries the entry's title and the start of its text to the service you picked. It never includes the visitor's IP address, browser or any other detail. Visitor text is escaped for each service, so it can't mention people, disguise links or change formatting. Pick a long random ntfy topic, or a protected one.

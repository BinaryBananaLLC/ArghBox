<?php
declare(strict_types=1);
defined('ARGHBOX_BOOT') || exit;

/*
 * Notifications (SPEC section 7c). `notify` gets a ping for each new visitor entry and for an entry hidden by reports;
 * `notify_daily` gets one summary a day. Targets: ntfy, Discord, Slack, Telegram, Google Chat, any JSON webhook, or
 * email through PHP mail(). Free, no cron: everything runs after the answer has gone to the client, and the daily
 * summary goes out with the first request after notify_daily_hour. Targets are parsed in config.php.
 */

const AB_NOTIFY_TIMEOUT = 5;
const AB_NOTIFY_EXCERPT = 280;
const AB_NOTIFY_DIGEST_LIST = 10;

// ---- Hooks called by the API ---------------------------------------------------

/** After a visitor's entry was stored (not for blocked authors, bots, the owner or the AI). */
function ab_notify_entry_later(array $row): void
{
    $cfg = ab_config();
    if (!$cfg['notify']) {
        return;
    }
    $admin = ab_notify_admin_url($cfg);
    ab_after_response(static function () use ($cfg, $row, $admin): void {
        $last = ab_notify_take_slot($cfg);
        if ($last === null) {
            return; // over notify_per_hour: the admin page and the daily summary still list it
        }
        ab_notify_send_all($cfg, $cfg['notify'], ab_notify_entry_message($cfg, $row, $admin, $last), 'instant');
    });
}

/** After visitors' reports hid a published entry (report_hide_at). */
function ab_notify_hidden_later(array $row, int $reporters): void
{
    $cfg = ab_config();
    if (!$cfg['notify']) {
        return;
    }
    $admin = ab_notify_admin_url($cfg);
    ab_after_response(static function () use ($cfg, $row, $reporters, $admin): void {
        $last = ab_notify_take_slot($cfg);
        if ($last === null) {
            return;
        }
        $site = ab_notify_site($cfg);
        $msg = ab_notify_base('hidden', 'Entry hidden after ' . $reporters . ' reports on ' . $site, $admin . '#reported', 'Review it', ['warning']);
        $msg['visitor'] = [(string)$row['title']];
        $msg['notes'] = ['Visitors reported it, so it waits as pending until you keep it or reject it.'];
        if ($last) {
            $msg['notes'][] = ab_notify_pause_note();
        }
        $msg['entries'] = [ab_notify_entry_out($cfg, $row, $admin)];
        ab_notify_send_all($cfg, $cfg['notify'], $msg, 'instant');
    });
}

/** On every API request: queue the daily summary check when notify_daily is set. Cheap when nothing is due. */
function ab_notify_daily_hook(array $cfg): void
{
    if (!$cfg['notify_daily']) {
        return;
    }
    $admin = ab_notify_admin_url($cfg);
    ab_after_response(static function () use ($cfg, $admin): void {
        ab_notify_daily_run($cfg, $admin, ab_now());
    });
}

/** Send the daily summary when its hour has passed and it was not sent yet. Returns the results, or null. */
function ab_notify_daily_run(array $cfg, string $admin, int $now): ?array
{
    $slot = ab_notify_slot($now, $cfg['notify_daily_hour'], $cfg['notify_timezone']);
    $db = ab_db();
    $state = ab_notify_meta($db, 'notify_daily');
    if ($state !== null && (int)($state['slot'] ?? 0) >= $slot) {
        return null;
    }
    // Claim this slot in a transaction, so two PHP workers never both send it.
    $since = ab_tx(static function (PDO $db) use ($slot, $now): ?int {
        $st = ab_notify_meta($db, 'notify_daily');
        if ($st !== null && (int)($st['slot'] ?? 0) >= $slot) {
            return null;
        }
        ab_notify_meta_set($db, 'notify_daily', ['slot' => $slot, 'since' => $now]);
        // The first run only starts counting: no summary of the whole history.
        return $st === null ? null : (int)($st['since'] ?? $now);
    });
    if ($since === null) {
        return null;
    }
    $msg = ab_notify_digest_message($cfg, $db, $admin, $since, $now);
    return $msg === null ? null : ab_notify_send_all($cfg, $cfg['notify_daily'], $msg, 'daily');
}

/** admin.notify_test: a test message to every target, sent now. Owner only. */
function ab_h_admin_notify_test(array $auth): void
{
    $cfg = ab_config();
    if ($auth['actor'] !== 'owner') {
        throw new AbError(403, 'forbidden', 'Only the owner can send a test notification.');
    }
    ab_rl_take_all([['notify_test', 10]]);
    $admin = ab_notify_admin_url($cfg);
    $msg = ab_notify_base('test', 'Test from ArghBox on ' . ab_notify_site($cfg), $admin, 'Open the admin page', ['white_check_mark']);
    $msg['notes'] = ['Notifications work. You get a message like this when a visitor sends feedback.'];
    $results = [];
    foreach (['instant' => $cfg['notify'], 'daily' => $cfg['notify_daily']] as $when => $targets) {
        if ($targets) {
            $results = array_merge($results, ab_notify_send_all($cfg, $targets, $msg, $when));
        }
    }
    ab_ok(['results' => $results]);
}

/**
 * For admin.stats: where messages go (masked) and how the last sending went. The owner also gets each ntfy target's
 * server and topic, the two things to type into the ntfy app to receive the pings. Never its token or password.
 */
function ab_notify_status(array $cfg, bool $owner = false): array
{
    $row = static function (array $t) use ($owner): array {
        $out = ['target' => ab_notify_label($t), 'format' => $t['format']];
        $parts = $owner && $t['format'] === 'ntfy' ? ab_notify_ntfy_parts($t['url']) : null;
        if ($parts !== null) {
            $out['subscribe'] = ['server' => $parts['server'], 'topic' => $parts['topic']];
        }
        return $out;
    };
    $list = static fn(array $targets): array => array_map($row, $targets);
    $last = ab_notify_meta(ab_db(), 'notify_last');
    return [
        'instant' => $list($cfg['notify']),
        'daily' => $list($cfg['notify_daily']),
        'daily_at' => sprintf('%02d:00', $cfg['notify_daily_hour']) . ' ' . $cfg['notify_timezone'],
        'per_hour' => $cfg['limits']['notify_per_hour'],
        'last' => $last === null ? null : [
            'at' => (string)($last['at'] ?? ''),
            'event' => (string)($last['event'] ?? ''),
            'results' => is_array($last['results'] ?? null) ? array_values($last['results']) : [],
        ],
    ];
}

// ---- Messages --------------------------------------------------------------------

function ab_notify_base(string $event, string $title, string $link, string $linkLabel, array $tags): array
{
    return ['event' => $event, 'title' => $title, 'lead' => [], 'visitor' => [], 'notes' => [], 'link' => $link,
        'link_label' => $linkLabel, 'tags' => $tags, 'entries' => [], 'counts' => null];
}

function ab_notify_site(array $cfg): string
{
    $name = trim($cfg['site_name']);
    if ($name !== '' && $name !== 'My site') {
        return $name;
    }
    $host = (string)parse_url($cfg['site_url'], PHP_URL_HOST);
    return $host !== '' ? $host : ($name !== '' ? $name : 'your site');
}

/** The type's English (or first) label: "Bug", "Region". Lower case for "New bug on ...". */
function ab_notify_type_label(array $cfg, string $type, bool $lower = true): string
{
    $l = $type;
    foreach (ab_types_brief($cfg) as $t) {
        if ($t['id'] === $type) {
            $l = (string)$t['label'];
        }
    }
    if (!$lower) {
        return $l;
    }
    return function_exists('mb_strtolower') ? mb_strtolower($l, 'UTF-8') : strtolower($l);
}

/** "2 ideas", "1 bug", or "Bug report: 2" when the label is not one plain English word. */
function ab_notify_type_count(array $cfg, string $type, int $n): string
{
    $l = ab_notify_type_label($cfg, $type);
    if (preg_match('/^[a-z]+$/', $l) === 1) {
        return $n . ' ' . ($n === 1 ? $l : $l . 's');
    }
    return ab_notify_type_label($cfg, $type, false) . ': ' . $n;
}

/** One line of visitor text: no line breaks, at most $max characters. */
function ab_notify_line(string $s, int $max): string
{
    $s = trim(preg_replace('/\s+/u', ' ', ab_strip_invisible($s, true)) ?? '');
    return ab_strlen($s) > $max ? rtrim(ab_truncate($s, $max - 1)) . '…' : $s;
}

function ab_notify_pause_note(): string
{
    return 'That is the last ping this hour: ArghBox pauses them so a flood cannot flood your phone. The admin page lists everything.';
}

function ab_notify_entry_out(array $cfg, array $row, string $admin): array
{
    $site = rtrim($cfg['site_url'], '/');
    return [
        'id' => (int)$row['id'], 'type' => (string)$row['type'], 'title' => (string)$row['title'], 'body' => (string)$row['body'],
        'state' => (string)$row['state'], 'created_at' => (string)$row['created_at'],
        'url' => $row['state'] === 'published' && $site !== '' ? $site . '/#arghbox-' . (int)$row['id'] : null,
        'admin_url' => $admin . '#' . ($row['state'] === 'published' ? 'published' : 'pending'),
    ];
}

function ab_notify_entry_message(array $cfg, array $row, string $admin, bool $last): array
{
    $type = (string)$row['type'];
    $published = $row['state'] === 'published';
    $msg = ab_notify_base('entry', 'New ' . ab_notify_type_label($cfg, $type) . ' on ' . ab_notify_site($cfg),
        $admin . '#' . ($published ? 'published' : 'pending'), $published ? 'Open the admin page' : 'Review it',
        [['idea' => 'bulb', 'bug' => 'bug', 'question' => 'question'][$type] ?? 'speech_balloon']);
    $msg['visitor'][] = ab_notify_line((string)$row['title'], 200);
    if (trim((string)$row['body']) !== '') {
        $msg['visitor'][] = ab_notify_line((string)$row['body'], AB_NOTIFY_EXCERPT);
    }
    $msg['notes'][] = $published ? 'It is already on your site.' : 'It waits for your review (or ask your AI to "empty the ArghBox").';
    if ($last) {
        $msg['notes'][] = ab_notify_pause_note();
    }
    $msg['entries'] = [ab_notify_entry_out($cfg, $row, $admin)];
    return $msg;
}

/** The daily summary of what arrived in [since, now). Null when there is nothing new. */
function ab_notify_digest_message(array $cfg, PDO $db, string $admin, int $since, int $now): ?array
{
    $from = ab_iso($since);
    $to = ab_iso($now);
    $where = "source = 'visitor' AND state != 'rejected' AND created_at >= ? AND created_at < ?";
    $new = (int)ab_scalar($db, "SELECT COUNT(*) FROM entries WHERE $where", [$from, $to]);
    $reportedNew = (int)ab_scalar($db, 'SELECT COUNT(DISTINCT entry_id) FROM reports WHERE cleared_at IS NULL AND created_at >= ? AND created_at < ?', [$from, $to]);
    if ($new === 0 && $reportedNew === 0) {
        return null;
    }
    $rows = ab_all($db, "SELECT * FROM entries WHERE $where ORDER BY id LIMIT " . AB_NOTIFY_DIGEST_LIST, [$from, $to]);
    // Counts per type, in the order of config.php "types" (types no longer configured go last).
    $byType = array_fill_keys(ab_type_ids(), 0);
    foreach (ab_all($db, "SELECT type, COUNT(*) AS n FROM entries WHERE $where GROUP BY type", [$from, $to]) as $r) {
        $byType[(string)$r['type']] = (int)$r['n'];
    }
    $byType = array_filter($byType);
    $pending = (int)ab_scalar($db, "SELECT COUNT(*) FROM entries WHERE state = 'pending'");
    $flagged = (int)ab_scalar($db, "SELECT COUNT(*) FROM entries WHERE state = 'flagged'");
    $reported = (int)ab_scalar($db, 'SELECT COUNT(*) FROM entries WHERE ' . AB_SQL_REPORTED);
    $site = ab_notify_site($cfg);
    $title = $new > 0
        ? $site . ': ' . $new . ' new ' . ($new === 1 ? 'entry' : 'entries')
        : $site . ': ' . $reportedNew . ($reportedNew === 1 ? ' entry was' : ' entries were') . ' reported';
    $msg = ab_notify_base('digest', $title, $admin . ($pending > 0 ? '#pending' : ($reported > 0 ? '#reported' : '')), 'Open the admin page', ['inbox_tray']);
    foreach ($rows as $r) {
        $msg['visitor'][] = ab_notify_type_label($cfg, (string)$r['type'], false) . ': ' . ab_notify_line((string)$r['title'], 120);
        $msg['entries'][] = ab_notify_entry_out($cfg, $r, $admin);
    }
    if ($new > count($rows)) {
        $msg['notes'][] = '…and ' . ($new - count($rows)) . ' more.';
    }
    if ($new > 0) {
        $parts = [];
        foreach ($byType as $type => $n) {
            $parts[] = ab_notify_type_count($cfg, (string)$type, $n);
        }
        $msg['lead'][] = 'New since ' . ab_notify_local_time($since, $cfg['notify_timezone']) . ': ' . implode(', ', $parts) . '.';
    }
    $wait = [];
    if ($pending > 0) {
        $wait[] = $pending . ' pending';
    }
    if ($flagged > 0) {
        $wait[] = $flagged . ' that need you';
    }
    if ($reported > 0) {
        $wait[] = $reported . ' reported';
    }
    $msg['notes'][] = $wait ? 'Waiting for you: ' . implode(', ', $wait) . '.' : 'Nothing is waiting for review.';
    $msg['counts'] = ['new' => $new, 'by_type' => (object)$byType, 'reported_new' => $reportedNew,
        'pending' => $pending, 'flagged' => $flagged, 'reported' => $reported];
    return $msg;
}

function ab_notify_local_time(int $t, string $tz): string
{
    $d = (new DateTimeImmutable('@' . $t))->setTimezone(new DateTimeZone($tz));
    return $d->format('D H:i') . ' ' . $tz;
}

/** The latest notify_daily_hour:00 in the time zone that is not after $now, as a Unix time. */
function ab_notify_slot(int $now, int $hour, string $tz): int
{
    $d = (new DateTimeImmutable('@' . $now))->setTimezone(new DateTimeZone($tz))->setTime($hour, 0);
    if ($d->getTimestamp() > $now) {
        $d = $d->modify('-1 day')->setTime($hour, 0);
    }
    return $d->getTimestamp();
}

/** The admin page URL, from site_url (like the Atom feed) or else this request's host. */
function ab_notify_admin_url(array $cfg): string
{
    $script = preg_replace('/[^A-Za-z0-9_.\/-]/', '', (string)($_SERVER['SCRIPT_NAME'] ?? '/arghbox/api.php')) ?? '';
    $dir = rtrim(str_replace('\\', '/', dirname($script === '' ? '/arghbox/api.php' : $script)), '/');
    $p = parse_url($cfg['site_url']);
    if (is_array($p) && !empty($p['host']) && in_array(strtolower((string)($p['scheme'] ?? '')), ['http', 'https'], true)) {
        $origin = strtolower($p['scheme']) . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '');
    } else {
        $host = preg_replace('/[^A-Za-z0-9.:\[\]-]/', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost')) ?? 'localhost';
        $origin = (ab_is_https() ? 'https' : 'http') . '://' . $host;
    }
    return $origin . $dir . '/admin/';
}

// ---- Sending ---------------------------------------------------------------------

/**
 * Count one instant ping against limits.notify_per_hour. Returns null when the hour's pings are used up, true for the
 * last one allowed (the message then says that pings pause), false otherwise.
 */
function ab_notify_take_slot(array $cfg): ?bool
{
    $max = (int)$cfg['limits']['notify_per_hour'];
    return ab_tx(static function (PDO $db) use ($max): ?bool {
        $row = ab_one($db, 'SELECT window_start, count FROM limits WHERE key = ?', ['notify|instant']);
        $n = ($row !== null && ab_now() - (int)$row['window_start'] < 3600) ? (int)$row['count'] : 0;
        if ($n >= $max) {
            return null;
        }
        ab_rl_hit($db, 'notify|instant');
        return $n + 1 === $max;
    });
}

/** Send one message to each target, log failures and remember the outcome for the admin page. */
function ab_notify_send_all(array $cfg, array $targets, array $msg, string $when): array
{
    $results = [];
    foreach ($targets as $t) {
        $r = ab_notify_send($cfg, $t, $msg);
        if (!$r['ok']) {
            ab_log_error('notify: ' . $t['format'] . ' ' . ab_notify_label($t) . ' failed: ' . $r['error']);
        }
        $results[] = ['target' => ab_notify_label($t), 'format' => $t['format'], 'when' => $when, 'ok' => $r['ok'], 'error' => $r['error']];
    }
    try {
        ab_tx(static function (PDO $db) use ($msg, $results): void {
            ab_notify_meta_set($db, 'notify_last', ['at' => ab_iso(), 'event' => $msg['event'], 'results' => $results]);
        });
    } catch (Throwable $e) {
        ab_log_error('notify: could not record the result: ' . $e->getMessage());
    }
    return $results;
}

/** Returns ['ok' => bool, 'error' => string]. Never throws. */
function ab_notify_send(array $cfg, array $t, array $msg): array
{
    try {
        if ($t['format'] === 'email') {
            return ab_notify_mail($cfg, $t, $msg);
        }
        [$url, $body] = ab_notify_request($cfg, $t, $msg);
        $headers = ['Content-Type: application/json', 'Accept: application/json', 'User-Agent: ArghBox/' . ARGHBOX_VERSION];
        if ($t['token'] !== '') {
            $headers[] = 'Authorization: Bearer ' . $t['token'];
        }
        $res = ab_http_post($url, ab_json($body), $headers, AB_NOTIFY_TIMEOUT);
        if ($res['status'] >= 200 && $res['status'] < 300) {
            return ['ok' => true, 'error' => ''];
        }
        if ($res['status'] === 0) {
            return ['ok' => false, 'error' => 'Could not reach the service (' . ab_truncate($res['detail'], 200) . ').'];
        }
        $said = trim(preg_replace('/\s+/u', ' ', strip_tags((string)$res['body'])) ?? '');
        if ($said === '' || preg_match('//u', $said) !== 1) {
            $said = '';
        }
        return ['ok' => false, 'error' => 'The service answered HTTP ' . $res['status'] . ($said !== '' ? ': ' . ab_truncate($said, 200) : '') . '.'];
    } catch (Throwable $e) {
        return ['ok' => false, 'error' => ab_truncate($e->getMessage(), 300)];
    }
}

/** [url, body] for one webhook target. Visitor text is escaped for each service's markup. */
function ab_notify_request(array $cfg, array $t, array $msg): array
{
    switch ($t['format']) {
        case 'ntfy':
            // ntfy's JSON publishing: POST to the server root with the topic in the body (UTF-8 safe titles).
            $parts = ab_notify_ntfy_parts($t['url']);
            if ($parts === null) {
                throw new RuntimeException('The ntfy URL needs a topic at the end, like https://ntfy.sh/your-long-random-topic.');
            }
            return [$parts['publish'], [
                'topic' => $parts['topic'],
                'title' => $msg['title'],
                'message' => ab_notify_text($msg, null),
                'tags' => $msg['tags'],
                'priority' => $msg['event'] === 'hidden' ? 4 : 3,
                'click' => $msg['link'],
                'actions' => [['action' => 'view', 'label' => $msg['link_label'], 'url' => $msg['link'], 'clear' => true]],
            ]];
        case 'discord':
            $esc = static function (string $s): string {
                $s = preg_replace('/([\\\\*_~`|\[\]<>@])/u', '\\\\$1', $s) ?? '';
                return preg_replace('/^([#>-])/u', '\\\\$1', $s) ?? '';
            };
            $text = '**' . $esc($msg['title']) . "**\n" . ab_notify_text($msg, $esc) . "\n<" . $msg['link'] . '>';
            // flags 4: no link previews. allowed_mentions: visitor text can never ping anyone.
            return [$t['url'], ['username' => 'ArghBox', 'content' => ab_truncate($text, 2000), 'allowed_mentions' => ['parse' => []], 'flags' => 4]];
        case 'slack':
            $esc = static fn(string $s): string => str_replace(['&', '<', '>'], ['&amp;', '&lt;', '&gt;'], $s);
            $text = '*' . $esc($msg['title']) . "*\n" . ab_notify_text($msg, $esc) . "\n<" . $msg['link'] . '|' . $msg['link_label'] . '>';
            return [$t['url'], ['text' => $text, 'unfurl_links' => false, 'unfurl_media' => false]];
        case 'google_chat':
            $esc = static fn(string $s): string => str_replace(['<', '>'], ['‹', '›'], $s);
            $text = '*' . $esc($msg['title']) . "*\n" . ab_notify_text($msg, $esc) . "\n<" . $msg['link'] . '|' . $msg['link_label'] . '>';
            return [$t['url'], ['text' => ab_truncate($text, 4000)]];
        case 'telegram':
            // https://api.telegram.org/bot<token>/sendMessage?chat_id=<id>: the query moves into the JSON body. Plain text, no parse_mode.
            $p = parse_url($t['url']);
            parse_str((string)($p['query'] ?? ''), $params);
            if (!isset($params['chat_id']) || $params['chat_id'] === '') {
                throw new RuntimeException('Add ?chat_id=<your chat id> to the Telegram URL.');
            }
            $url = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '') . (string)($p['path'] ?? '');
            $text = $msg['title'] . "\n\n" . ab_notify_text($msg, null) . "\n" . $msg['link'];
            return [$url, $params + ['text' => ab_truncate($text, 4000), 'link_preview_options' => ['is_disabled' => true]]];
        default: // json: for n8n, Zapier, Make, Home Assistant, Gotify, Mattermost, Rocket.Chat, your own code
            $plain = ab_notify_text($msg, null);
            return [$t['url'], [
                'event' => $msg['event'],
                'site' => ['name' => $cfg['site_name'], 'url' => $cfg['site_url']],
                'title' => $msg['title'],
                'message' => $plain,
                'text' => $msg['title'] . "\n" . $plain . "\n" . $msg['link'],
                'link' => $msg['link'],
                'entries' => $msg['entries'],
                'counts' => $msg['counts'],
                'sent_at' => ab_iso(),
            ]];
    }
}

/** Our lead lines, the visitor lines, then our notes, one per line, each through $esc. */
function ab_notify_text(array $msg, ?callable $esc): string
{
    $lines = [];
    foreach (array_merge($msg['lead'], $msg['visitor'], $msg['notes']) as $s) {
        $lines[] = $esc === null ? $s : $esc($s);
    }
    return implode("\n", $lines);
}

/** Email through PHP mail(): plain text, UTF-8, quoted-printable. */
function ab_notify_mail(array $cfg, array $t, array $msg): array
{
    if (!function_exists('mail')) {
        return ['ok' => false, 'error' => 'PHP mail() is turned off on this host. Use ntfy or another service instead.'];
    }
    $site = ab_notify_site($cfg);
    $body = implode("\r\n", array_merge($msg['lead'], $msg['visitor'], $msg['visitor'] ? [''] : [], $msg['notes'], ['', $msg['link_label'] . ': ' . $msg['link'], '',
        '-- ', 'ArghBox on ' . $site . '. Change or stop these emails in config.php (notify, notify_daily).']));
    $subject = '=?UTF-8?B?' . base64_encode(ab_notify_line($msg['title'], 150)) . '?=';
    $headers = [
        'MIME-Version' => '1.0',
        'Content-Type' => 'text/plain; charset=UTF-8',
        'Content-Transfer-Encoding' => 'quoted-printable',
        'Auto-Submitted' => 'auto-generated',
        'X-Mailer' => 'ArghBox',
    ];
    [$name, $addr] = $cfg['notify_from'];
    $params = '';
    if ($addr !== '') {
        $name = $name === '' ? 'ArghBox' : $name;
        $headers['From'] = (preg_match('/^[A-Za-z0-9 .,_-]+$/', $name) ? $name : '=?UTF-8?B?' . base64_encode($name) . '?=') . ' <' . $addr . '>';
        $params = '-f' . $addr;
    }
    $ok = @mail($t['address'], $subject, quoted_printable_encode($body), $headers, $params);
    if ($ok) {
        return ['ok' => true, 'error' => ''];
    }
    $last = error_get_last();
    return ['ok' => false, 'error' => 'PHP mail() refused the message' . ($last !== null ? ' (' . ab_truncate((string)$last['message'], 200) . ')' : '') . '.'];
}

/**
 * An ntfy URL in parts: the topic (its last path segment), the server a person subscribes on (no credentials, no
 * query) and the root ArghBox publishes to (credentials and query kept). Null when there is no topic.
 */
function ab_notify_ntfy_parts(string $url): ?array
{
    $p = parse_url($url);
    $path = rtrim((string)($p['path'] ?? ''), '/');
    $cut = (int)strrpos($path, '/');
    $topic = (string)substr($path, $cut + 1);
    if ($topic === '' || !isset($p['scheme'], $p['host'])) {
        return null;
    }
    $scheme = strtolower($p['scheme']) . '://';
    $host = strtolower($p['host']) . (isset($p['port']) ? ':' . $p['port'] : '') . substr($path, 0, $cut);
    $auth = isset($p['user']) ? $p['user'] . (isset($p['pass']) ? ':' . $p['pass'] : '') . '@' : '';
    return [
        'topic' => $topic,
        'server' => $scheme . $host,
        'publish' => $scheme . $auth . $host . '/' . (isset($p['query']) ? '?' . $p['query'] : ''),
    ];
}

/** A short, masked name for a target: enough to recognise it on the admin page, not enough to use it. */
function ab_notify_label(array $t): string
{
    if ($t['format'] === 'email') {
        $at = (int)strrpos($t['address'], '@');
        return ab_truncate(substr($t['address'], 0, $at), 1) . '…' . substr($t['address'], $at);
    }
    $p = parse_url($t['url']);
    $host = strtolower((string)($p['host'] ?? '')) . (isset($p['port']) ? ':' . $p['port'] : '');
    $path = trim((string)($p['path'] ?? ''), '/');
    if ($t['format'] === 'ntfy' && $path !== '') {
        $topic = substr($path, (int)strrpos('/' . $path, '/'));
        return $host . '/' . substr($topic, 0, 4) . '…';
    }
    return $host . ($path !== '' ? '/…' : '');
}

// ---- State in the meta table -------------------------------------------------------

function ab_notify_meta(PDO $db, string $key): ?array
{
    $v = ab_scalar($db, 'SELECT value FROM meta WHERE key = ?', [$key]);
    $d = is_string($v) ? json_decode($v, true) : null;
    return is_array($d) ? $d : null;
}

function ab_notify_meta_set(PDO $db, string $key, array $value): void
{
    $db->prepare('INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        ->execute([$key, ab_json($value)]);
}

<?php
declare(strict_types=1);
defined('ARGHBOX_BOOT') || exit;

function ab_config_defaults(): array
{
    return [
        'site_name' => 'My site',
        'site_url' => '',
        'about' => '',
        'turnstile_site_key' => '',
        'turnstile_secret_key' => '',
        'turnstile_verify_url' => 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        'secret' => '',
        'owner_token_sha256' => '',
        'triage_token_sha256' => '',
        'trusted_ip_header' => '',
        'allowed_origins' => [],
        'data_dir' => null,
        'moderation' => 'pending',
        'auto_apply_min_confidence' => 80,
        'credit' => true,
        'tags' => [],
        'types' => AB_BUILTIN_TYPES,
        'welcome' => '',
        'read_token_sha256' => '',
        'mcp_enabled' => true,
        'mcp_allow_public_comments' => false, // deprecated alias of triage_public_writes
        'triage_public_writes' => false,
        'journal_mode' => 'delete',
        'trusted_proxies' => [],
        'turnstile_hostnames' => [],
        'contact_url' => '',
        'report_hide_at' => 3,
        'app_pass' => false,
        'notify' => [],
        'notify_daily' => [],
        'notify_daily_hour' => 8,
        'notify_timezone' => 'UTC',
        'notify_from' => '',
        'limits' => [
            'entries_per_hour' => 5,
            'votes_per_hour' => 60,
            'sessions_per_hour' => 20,
            'votes_per_ip_per_entry' => 3,
            'admin_logins_per_hour' => 10,
            'pass_ttl_seconds' => 1800,
            'min_fill_ms' => 2500,
            'max_links' => 2,
            'mcp_calls_per_minute' => 120,
            'mcp_writes_per_minute' => 30,
            'sessions_global_per_hour' => 2000,
            'auth_failures_global_per_hour' => 500,
            'mine_per_hour' => 120,
            'reports_per_hour' => 10,
            'block_days' => 90,
            'notify_per_hour' => 12,
        ],
    ];
}

const AB_NOTIFY_FORMATS = ['ntfy', 'discord', 'slack', 'telegram', 'google_chat', 'json', 'email'];
const AB_NOTIFY_MAX_TARGETS = 5;

/**
 * Clean a `notify` or `notify_daily` list (SPEC section 7c). An item is a URL string or ['url' => ..., 'format' => ...,
 * 'token' => ...]; a single string counts as a list of one. Returns [targets, ignored] where a target is
 * ['url', 'format', 'token', 'address'] and ignored counts the items that were dropped as unusable.
 */
function ab_clean_notify_targets($v): array
{
    if (is_string($v)) {
        $v = $v === '' ? [] : [$v];
    }
    $out = [];
    $ignored = 0;
    foreach (is_array($v) ? $v : [] as $item) {
        $t = ab_clean_notify_target($item);
        if ($t === null || count($out) >= AB_NOTIFY_MAX_TARGETS) {
            $ignored++;
            continue;
        }
        $out[] = $t;
    }
    return [$out, $ignored];
}

function ab_clean_notify_target($item): ?array
{
    if (is_string($item)) {
        $item = ['url' => $item];
    }
    if (!is_array($item) || !is_string($item['url'] ?? null)) {
        return null;
    }
    $url = trim($item['url']);
    if ($url === '' || strlen($url) > 2000 || preg_match('/[\s\p{Cc}]/u', $url) !== 0) {
        return null;
    }
    $format = is_string($item['format'] ?? null) ? strtolower(trim($item['format'])) : '';
    $token = is_string($item['token'] ?? null) ? trim($item['token']) : '';
    if ($token !== '' && preg_match('/^[\x21-\x7E]{1,500}$/', $token) !== 1) {
        return null;
    }
    if (strncasecmp($url, 'mailto:', 7) === 0) {
        $addr = rawurldecode(substr($url, 7));
        if (filter_var($addr, FILTER_VALIDATE_EMAIL) === false || ($format !== '' && $format !== 'email')) {
            return null;
        }
        return ['url' => 'mailto:' . $addr, 'format' => 'email', 'token' => '', 'address' => $addr];
    }
    $p = parse_url($url);
    if (!is_array($p) || !in_array(strtolower((string)($p['scheme'] ?? '')), ['http', 'https'], true) || empty($p['host'])) {
        return null;
    }
    if ($format === '') {
        $format = ab_notify_detect_format(strtolower((string)$p['host']), (string)($p['path'] ?? ''));
    }
    if ($format === 'email' || !in_array($format, AB_NOTIFY_FORMATS, true)) {
        return null;
    }
    return ['url' => $url, 'format' => $format, 'token' => $token, 'address' => ''];
}

/** Which service a webhook URL belongs to, from its host. Anything unknown gets the generic JSON body. */
function ab_notify_detect_format(string $host, string $path): string
{
    if ($host === 'ntfy.sh' || strncmp($host, 'ntfy.', 5) === 0) {
        return 'ntfy';
    }
    if (in_array($host, ['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com'], true) && strncmp($path, '/api/webhooks/', 14) === 0) {
        return 'discord';
    }
    if ($host === 'hooks.slack.com') {
        return 'slack';
    }
    if ($host === 'api.telegram.org') {
        return 'telegram';
    }
    if ($host === 'chat.googleapis.com') {
        return 'google_chat';
    }
    return 'json';
}

/** notify_from: '' or a valid address, optionally with a display name ("Name <me@example.com>"). Returns [name, address]. */
function ab_clean_notify_from($v): array
{
    if (!is_string($v) || trim($v) === '' || preg_match('/[\r\n\p{Cc}]/u', $v) !== 0 || strlen($v) > 300) {
        return ['', ''];
    }
    $v = trim($v);
    $name = '';
    $addr = $v;
    if (preg_match('/^(.*)<([^<>\s]+)>$/u', $v, $m)) {
        $name = trim(str_replace('"', '', $m[1]));
        $addr = $m[2];
    }
    return filter_var($addr, FILTER_VALIDATE_EMAIL) === false ? ['', ''] : [$name, $addr];
}

const AB_BUILTIN_TYPES = ['idea', 'bug', 'question'];
// The texts a type may set, with their longest length. Each is a string or ['en' => ..., 'pl' => ...].
const AB_TYPE_TEXTS = ['label' => 30, 'title' => 80, 'placeholder' => 120, 'details' => 120, 'submit' => 40];

/**
 * The entry types visitors can pick (SPEC section 3, "Entry types"), in order. An item is a built-in id ('idea', 'bug', 'question') or an
 * array ['id' => 'region', 'label' => 'Region', 'title' => ..., 'placeholder' => ..., 'details' => ..., 'submit' => ...].
 * A built-in may override its texts; a custom type needs a label (its title defaults to the label). Bad or repeated
 * items are dropped, at most 8 are kept, and an empty result means the three built-ins.
 * An item with a 'url' is a link type: the form leads there, and it is not a type of entries. A bad url drops the item.
 * $warnings gets the lines for the health check.
 */
function ab_clean_types($v, array &$warnings = []): array
{
    $out = [];
    foreach (is_array($v) ? $v : [] as $item) {
        if (is_string($item)) {
            $item = ['id' => $item];
        }
        $id = is_array($item) && is_string($item['id'] ?? null) ? strtolower(trim($item['id'])) : '';
        if (!preg_match('/^[a-z][a-z0-9_]{1,19}$/', $id) || isset($out[$id])) {
            continue;
        }
        $t = ['id' => $id];
        if (array_key_exists('url', $item)) {
            if (!ab_is_type_url($item['url'])) {
                $warnings[] = 'types: ' . $id . ' was left out: its url must be http(s) or a path starting with one "/", without spaces, at most 300 characters.';
                continue;
            }
            $t['url'] = $item['url'];
        }
        foreach (AB_TYPE_TEXTS as $k => $max) {
            $s = ab_clean_type_text($item[$k] ?? null, $max);
            if ($s !== null) {
                $t[$k] = $s;
            }
        }
        if (!in_array($id, AB_BUILTIN_TYPES, true)) {
            if (!isset($t['label'])) {
                continue;
            }
            $t += ['title' => $t['label']];
        }
        $out[$id] = $t;
        if (count($out) === 8) {
            break;
        }
    }
    if (ab_form_types($out)) {
        return array_values($out);
    }
    // Nothing for the form: add the built-ins that are not links. When all three are, they replace their links.
    $add = array_values(array_diff(AB_BUILTIN_TYPES, array_keys($out))) ?: AB_BUILTIN_TYPES;
    if ($out) {
        $warnings[] = 'types: only link types were left, so visitors also get built-in types.';
    }
    $links = array_slice(array_values(array_diff_key($out, array_flip($add))), 0, 8 - count($add));
    return array_merge(array_map(static fn(string $id): array => ['id' => $id], $add), $links);
}

/** The types entries can have, which is every type that is not a link. */
function ab_form_types(array $types): array
{
    return array_values(array_filter($types, static fn(array $t): bool => !isset($t['url'])));
}

/** A link type's url: http(s), or a path on the same site. No backslash: browsers read "/\host" as "//host". */
function ab_is_type_url($v): bool
{
    if (!is_string($v) || strlen($v) > 300 || preg_match('/[\s\p{Cc}\p{Cf}\\\\]/u', $v) !== 0) {
        return false;
    }
    if (preg_match('~^/(?!/)~', $v) === 1) {
        return true;
    }
    return preg_match('~^https?://[^/?#]~i', $v) === 1 && !empty(parse_url($v)['host']);
}

/** One type text: a string, or a map of language code => string. Returns null when nothing usable is left. */
function ab_clean_type_text($v, int $max)
{
    $one = static function ($s) use ($max): string {
        if (!is_string($s) || preg_match('//u', $s) !== 1) {
            return '';
        }
        // Line breaks and tabs are control characters too: they become spaces before the others are taken out.
        $s = ab_strip_invisible(preg_replace('/\p{Cc}+/u', ' ', $s) ?? '');
        return ab_truncate(trim(preg_replace('/\s+/u', ' ', $s) ?? ''), $max);
    };
    if (!is_array($v)) {
        $s = $one($v);
        return $s === '' ? null : $s;
    }
    $map = [];
    foreach ($v as $lang => $s) {
        $lang = strtolower(trim((string)$lang));
        if (preg_match('/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/', $lang) && ($s = $one($s)) !== '') {
            $map[$lang] = $s;
        }
    }
    return $map ?: null;
}

/** The configured ids an entry can have, in order (link types are not among them). */
function ab_type_ids(): array
{
    return array_column(ab_form_types(ab_config()['types']), 'id');
}

/** Throws invalid_input unless $v is a configured type id. */
function ab_check_type($v): string
{
    $ids = ab_type_ids();
    if (!is_string($v) || !in_array($v, $ids, true)) {
        $last = array_pop($ids);
        throw ab_invalid('type', 'The type must be ' . ($ids ? implode(', ', $ids) . ' or ' : '') . $last . '.');
    }
    return $v;
}

/** [{id, label}] with one English (or first) label each, for the admin page and the triage AI. */
function ab_types_brief(array $cfg): array
{
    $names = ['idea' => 'Idea', 'bug' => 'Bug', 'question' => 'Question'];
    return array_map(static function (array $t) use ($names): array {
        $l = $t['label'] ?? ($names[$t['id']] ?? $t['id']);
        return ['id' => $t['id'], 'label' => is_array($l) ? ($l['en'] ?? reset($l)) : $l];
    }, ab_form_types($cfg['types']));
}

function ab_document_root(): string
{
    return (string)($_SERVER['DOCUMENT_ROOT'] ?? '');
}

/** A contact link for the dialog footer: https://, http:// or mailto:, at most 300 chars, no whitespace or control characters. Else ''. */
function ab_clean_contact_url($v): string
{
    if (!is_string($v) || $v === '' || strlen($v) > 300 || preg_match('/[\s\p{Cc}\p{Cf}]/u', $v) !== 0) {
        return '';
    }
    if (preg_match('~^mailto:[^:]~i', $v) === 1) {
        return $v;
    }
    if (preg_match('~^https?://~i', $v) === 1) {
        $p = parse_url($v);
        return is_array($p) && !empty($p['host']) ? $v : '';
    }
    return '';
}

/** Locate config.php. Returns [path, location] or null. */
function ab_config_locate(): ?array
{
    $env = getenv('ARGHBOX_CONFIG');
    if (is_string($env) && $env !== '' && is_file($env)) {
        return [$env, 'env'];
    }
    $doc = ab_document_root();
    if ($doc !== '') {
        $p = dirname($doc) . '/arghbox-private/config.php';
        if (is_file($p)) {
            return [$p, 'private'];
        }
    }
    $local = dirname(__DIR__) . '/config.php';
    if (is_file($local)) {
        return [$local, 'local'];
    }
    return null;
}

/**
 * Load and normalize the configuration. Returns null when no config file exists.
 * Throws AbError(503 not_configured) when the file exists but is unusable.
 */
function ab_config_load(): ?array
{
    static $cache = false;
    if ($cache !== false) {
        return $cache;
    }
    $loc = ab_config_locate();
    if ($loc === null) {
        return $cache = null;
    }
    $loaded = (static function (string $path) {
        return require $path;
    })($loc[0]);
    if (!is_array($loaded)) {
        throw new AbError(503, 'not_configured', 'config.php must return an array.');
    }
    $cfg = ab_config_defaults();
    $limits = $cfg['limits'];
    foreach ($loaded as $k => $v) {
        if ($k !== 'limits' && array_key_exists($k, $cfg)) {
            $cfg[$k] = $v;
        }
    }
    if (isset($loaded['limits']) && is_array($loaded['limits'])) {
        foreach ($limits as $k => $default) {
            if (isset($loaded['limits'][$k]) && is_numeric($loaded['limits'][$k])) {
                $limits[$k] = (int)$loaded['limits'][$k];
            }
        }
    }
    $cfg['limits'] = $limits;
    $cfg['allowed_origins'] = array_values(array_filter(array_map(
        static fn($o) => rtrim(trim((string)$o), '/'),
        is_array($cfg['allowed_origins']) ? $cfg['allowed_origins'] : []
    ), static fn($o) => $o !== ''));
    $cfg['moderation'] = $cfg['moderation'] === 'publish' ? 'publish' : 'pending';
    $cfg['credit'] = (bool)$cfg['credit'];
    $cfg['journal_mode'] = strtolower((string)$cfg['journal_mode']) === 'wal' ? 'wal' : 'delete';
    $cfg['mcp_enabled'] = (bool)$cfg['mcp_enabled'];
    // triage_public_writes is the real switch; mcp_allow_public_comments is its deprecated alias.
    $cfg['triage_public_writes'] = (bool)$cfg['triage_public_writes'] || (bool)$cfg['mcp_allow_public_comments'];
    $cfg['mcp_allow_public_comments'] = $cfg['triage_public_writes'];
    foreach (['trusted_proxies', 'turnstile_hostnames'] as $k) {
        $cfg[$k] = array_values(array_filter(array_map(
            static fn($o) => strtolower(trim((string)$o)),
            is_array($cfg[$k]) ? $cfg[$k] : []
        ), static fn($o) => $o !== ''));
    }
    $cfg['contact_url'] = ab_clean_contact_url($cfg['contact_url']);
    $cfg['report_hide_at'] = is_numeric($cfg['report_hide_at']) ? max(0, min(100, (int)$cfg['report_hide_at'])) : 3;
    $cfg['app_pass'] = $cfg['app_pass'] === true;
    $cfg['limits']['block_days'] = max(1, (int)$cfg['limits']['block_days']);
    $cfg['limits']['notify_per_hour'] = max(1, min(1000, (int)$cfg['limits']['notify_per_hour']));
    // Notifications (SPEC section 7c). Unusable items are dropped and counted for the health check.
    $warn = [];
    foreach (['notify', 'notify_daily'] as $k) {
        [$cfg[$k], $ignored] = ab_clean_notify_targets($cfg[$k]);
        if ($ignored > 0) {
            $warn[] = $k . ': ' . $ignored . ($ignored === 1 ? ' item was' : ' items were') . ' ignored (not an http(s) or mailto: URL, an unknown format, a bad token, or more than ' . AB_NOTIFY_MAX_TARGETS . ' items).';
        }
    }
    $hour = $cfg['notify_daily_hour'];
    $cfg['notify_daily_hour'] = is_numeric($hour) && (int)$hour >= 0 && (int)$hour <= 23 ? (int)$hour : 8;
    $tz = is_string($cfg['notify_timezone']) ? trim($cfg['notify_timezone']) : '';
    try {
        new DateTimeZone($tz === '' ? 'UTC' : $tz);
    } catch (Throwable $e) {
        $warn[] = 'notify_timezone "' . ab_truncate($tz, 60) . '" is not a time zone PHP knows (example: Europe/Warsaw). UTC is used.';
        $tz = 'UTC';
    }
    $cfg['notify_timezone'] = $tz === '' ? 'UTC' : $tz;
    $fromRaw = $cfg['notify_from'];
    $cfg['notify_from'] = ab_clean_notify_from($fromRaw);
    if (is_string($fromRaw) && trim($fromRaw) !== '' && $cfg['notify_from'][1] === '') {
        $warn[] = 'notify_from is not a valid email address, so the host\'s default sender is used.';
    }
    $cfg['_notify_warnings'] = $warn;
    $typeWarnings = [];
    $cfg['types'] = ab_clean_types($cfg['types'], $typeWarnings);
    $cfg['_type_warnings'] = $typeWarnings;
    $cfg['welcome'] = ab_truncate(trim(is_string($cfg['welcome']) ? $cfg['welcome'] : ''), 500);
    $cfg['read_token_sha256'] = strtolower((string)$cfg['read_token_sha256']);
    $cfg['auto_apply_min_confidence'] = (int)$cfg['auto_apply_min_confidence'];
    foreach (['site_name', 'site_url', 'about', 'turnstile_site_key', 'turnstile_secret_key', 'turnstile_verify_url',
              'secret', 'trusted_ip_header'] as $k) {
        $cfg[$k] = (string)$cfg[$k];
    }
    $cfg['owner_token_sha256'] = strtolower((string)$cfg['owner_token_sha256']);
    $cfg['triage_token_sha256'] = strtolower((string)$cfg['triage_token_sha256']);
    $cfg['data_dir'] = ($cfg['data_dir'] === null || $cfg['data_dir'] === '') ? null : (string)$cfg['data_dir'];
    $cfg['_location'] = $loc[1];
    $cfg['_valid'] = (bool)preg_match('/^[0-9a-fA-F]{64}$/', $cfg['secret']);
    return $cache = $cfg;
}

/** The usable configuration; throws 503 not_configured when there is none. */
function ab_config(): array
{
    $cfg = ab_config_load();
    if ($cfg === null) {
        throw new AbError(503, 'not_configured', 'ArghBox is not configured yet: config.php is missing.');
    }
    if (!$cfg['_valid']) {
        throw new AbError(503, 'not_configured', 'config.php needs a "secret" of 64 hex characters.');
    }
    return $cfg;
}

function ab_inside(string $path, string $root): bool
{
    $p = realpath($path);
    $r = realpath($root);
    if ($p === false || $r === false) {
        return false;
    }
    $p = rtrim(str_replace('\\', '/', $p), '/') . '/';
    $r = rtrim(str_replace('\\', '/', $r), '/') . '/';
    if (DIRECTORY_SEPARATOR === '\\') {
        $p = strtolower($p);
        $r = strtolower($r);
    }
    return strpos($p, $r) === 0;
}

function ab_dir_usable(string $dir, bool $create): bool
{
    if (!is_dir($dir)) {
        if (!$create || !@mkdir($dir, 0700, true)) {
            return false;
        }
    }
    return is_writable($dir);
}

/** Write a deny-all .htaccess and an empty index.html into a data directory when missing. */
function ab_protect_dir(string $dir): void
{
    try {
        $ht = $dir . '/.htaccess';
        if (!is_file($ht)) {
            @file_put_contents($ht, "# ArghBox: nothing in this folder is ever served.\n<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order deny,allow\n  Deny from all\n</IfModule>\n");
        }
        $ix = $dir . '/index.html';
        if (!is_file($ix)) {
            @file_put_contents($ix, '');
        }
    } catch (Throwable $e) {
        // Best effort.
    }
}

/**
 * Resolve the data directory. Returns ['path' => string, 'kind' => 'outside_webroot'|'inside_webroot_protected']
 * or null when nothing usable exists. A usable directory always gets a deny-all .htaccess and an index.html.
 */
function ab_data_dir_resolve(?array $cfg, bool $create = true): ?array
{
    $found = ab_data_dir_pick($cfg, $create);
    if ($found !== null && $create) {
        ab_protect_dir($found['path']);
    }
    return $found;
}

function ab_data_dir_pick(?array $cfg, bool $create): ?array
{
    $doc = ab_document_root();
    $classify = static function (string $dir) use ($doc): string {
        return ($doc !== '' && ab_inside($dir, $doc)) ? 'inside_webroot_protected' : 'outside_webroot';
    };
    if ($cfg !== null && $cfg['data_dir'] !== null) {
        $d = $cfg['data_dir'];
        if (ab_dir_usable($d, $create) && ($doc === '' || !ab_inside($d, $doc))) {
            return ['path' => rtrim($d, '/\\'), 'kind' => 'outside_webroot'];
        }
    }
    $env = getenv('ARGHBOX_DATA_DIR');
    if (is_string($env) && $env !== '' && ab_dir_usable($env, $create)) {
        return ['path' => rtrim($env, '/\\'), 'kind' => $classify($env)];
    }
    if ($doc !== '') {
        $p = dirname($doc) . '/arghbox-private';
        if (ab_dir_usable($p, $create)) {
            return ['path' => $p, 'kind' => 'outside_webroot'];
        }
    }
    $local = dirname(__DIR__) . '/data';
    if (is_dir($local) && is_writable($local)) {
        return ['path' => $local, 'kind' => 'inside_webroot_protected'];
    }
    return null;
}

/** Does the parent of the data directory look like a web root? Returns a warning or null. */
function ab_data_dir_warning(string $dataDir): ?string
{
    $parent = dirname($dataDir);
    $name = strtolower(basename($parent));
    if (in_array($name, ['public_html', 'www', 'htdocs', 'html'], true)) {
        return 'The data folder sits inside a folder named "' . $name . '", which is usually the web root. Move it above the web root.';
    }
    if (is_file($parent . '/index.php') || is_file($parent . '/index.html')) {
        return 'The data folder sits next to an index file, so its parent looks like a web root. Move it above the web root.';
    }
    return null;
}

/** Cached resolution using the loaded config. */
function ab_data_dir_state(): ?array
{
    static $state = false;
    if ($state !== false) {
        return $state;
    }
    try {
        $cfg = ab_config_load();
    } catch (Throwable $e) {
        $cfg = null;
    }
    return $state = ab_data_dir_resolve($cfg, true);
}

/** The resolved data dir for logging; never throws. */
function ab_data_dir_cached(): ?string
{
    try {
        $r = ab_data_dir_state();
        return $r['path'] ?? null;
    } catch (Throwable $e) {
        return null;
    }
}

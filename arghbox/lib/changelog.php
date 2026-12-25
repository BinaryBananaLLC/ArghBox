<?php
declare(strict_types=1);
defined('ARGHBOX_BOOT') || exit;

/**
 * The site's "What's new" notes (SPEC section 7d): an optional changelog.json next to config.php, written by the owner
 * or a deploy script. Visitors read it in the dialog's "What's new" tab. Nothing here writes the file.
 */

const AB_CHANGELOG_MAX_BYTES = 2097152;
const AB_CHANGELOG_MAX_VERSIONS = 50;
const AB_CHANGELOG_MAX_ITEMS = 30;
const AB_CHANGELOG_TYPES = ['new', 'improved', 'fixed'];

/** The notes visitors may see, newest first, and what is wrong with the file: [versions, warnings]. Never throws. */
function ab_changelog(): array
{
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }
    $loc = ab_config_locate();
    $file = $loc === null ? '' : dirname($loc[0]) . '/changelog.json';
    if ($file === '' || !is_file($file)) {
        return $cache = [[], []];
    }
    $size = @filesize($file);
    $raw = $size !== false && $size <= AB_CHANGELOG_MAX_BYTES ? @file_get_contents($file) : false;
    if ($raw === false) {
        return $cache = [[], ['changelog.json cannot be read, or it is larger than 2 MB. The What\'s new tab is hidden.']];
    }
    // Windows editors may save a byte order mark, which json_decode refuses.
    $raw = strncmp($raw, "\xEF\xBB\xBF", 3) === 0 ? substr($raw, 3) : $raw;
    // A version written without quotes, 2.0 or 1.10, would lose its last zero as a number: read it as text.
    // Inside a JSON string the quotes would be escaped, so this only ever matches a real key.
    $data = json_decode(preg_replace('/("version"\s*:\s*)(\d+\.\d+)(?=[\s,}])/', '$1"$2"', $raw) ?? $raw, true);
    if (!is_array($data) || !is_array($data['versions'] ?? null)) {
        return $cache = [[], ['changelog.json is not valid JSON with a "versions" list. The What\'s new tab is hidden.']];
    }
    $out = [];
    $bad = 0;
    $long = [];
    foreach ($data['versions'] as $v) {
        // No date: a draft of the next version. It stays private until the owner (or the deploy) dates it.
        if (is_array($v) && ($v['date'] ?? '') === '') {
            continue;
        }
        $cut = 0;
        $clean = ab_clean_changelog_version($v, $cut);
        if ($clean === null) {
            $bad++;
            continue;
        }
        $out[] = $clean;
        if ($cut > 0) {
            $long[] = $clean['version'];
        }
    }
    // Stable since PHP 8.0: versions of one day keep the order of the file.
    usort($out, static fn(array $a, array $b): int => strcmp($b['date'], $a['date']));
    $warn = [];
    if ($bad > 0) {
        $warn[] = 'changelog.json: ' . $bad . ($bad === 1 ? ' version is' : ' versions are') . ' not shown (a version needs a "version" like "2.4", a real "date" like "2026-12-24" and at least one item with text).';
    }
    if ($long) {
        $warn[] = 'changelog.json: text that is too long was cut in ' . count($long) . (count($long) === 1 ? ' version' : ' versions') . ' (' . implode(', ', array_slice($long, 0, 5)) . (count($long) > 5 ? ', ...' : '')
            . '). An item holds up to 500 characters with the addresses of its links, a title 120 and a version 40.';
    }
    return $cache = [array_slice($out, 0, AB_CHANGELOG_MAX_VERSIONS), $warn];
}

/**
 * One text of the notes, a string or {language: string}, of at most $max characters; null when nothing is left.
 * $cut counts the texts that were longer. A link is kept whole or left out: half an address leads somewhere else.
 */
function ab_changelog_text($v, int $max, int &$cut)
{
    $fit = static function (string $s) use ($max, &$cut): string {
        if (ab_strlen($s) <= $max) {
            return $s;
        }
        $cut++;
        $end = strlen(ab_truncate($s, $max));
        preg_match_all('~\[[^\[\]]+\]\(https?://[^\s()<>"]+\)|https?://[^\s<>"]+~iu', $s, $m, PREG_OFFSET_CAPTURE);
        foreach ($m[0] as [$link, $at]) {
            if ($at < $end && $at + strlen($link) > $end) {
                $end = $at;
                break;
            }
        }
        return rtrim(substr($s, 0, $end));
    };
    $v = ab_clean_type_text($v, PHP_INT_MAX);
    $texts = array_filter(array_map($fit, (array)$v), static fn(string $s): bool => $s !== '');
    return is_array($v) ? ($texts ?: null) : ($texts[0] ?? null);
}

/** One dated version as {version, date, title, items: [{type, text}]}, or null when it cannot be shown. */
function ab_clean_changelog_version($v, int &$cut): ?array
{
    if (!is_array($v)) {
        return null;
    }
    $name = $v['version'] ?? null;
    $name = ab_changelog_text(is_int($name) ? (string)$name : (is_string($name) ? $name : null), 40, $cut);
    $date = $v['date'] ?? null;
    if ($name === null || !is_string($date) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $date, $m) || !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) {
        return null;
    }
    $items = [];
    foreach (is_array($v['items'] ?? null) ? $v['items'] : [] as $item) {
        // An item is {type, text}, or just the text: a string or {language: string}.
        $full = is_array($item) && array_key_exists('text', $item);
        $text = ab_changelog_text($full ? $item['text'] : $item, 500, $cut);
        if ($text === null) {
            continue;
        }
        $type = $full && in_array($item['type'] ?? null, AB_CHANGELOG_TYPES, true) ? $item['type'] : '';
        $items[] = ['type' => $type, 'text' => $text];
        if (count($items) === AB_CHANGELOG_MAX_ITEMS) {
            break;
        }
    }
    return $items ? ['version' => $name, 'date' => $date, 'title' => ab_changelog_text($v['title'] ?? null, 120, $cut), 'items' => $items] : null;
}

function ab_h_changelog(): void
{
    ab_config();
    ab_ok(['versions' => ab_changelog()[0]]);
}

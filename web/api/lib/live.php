<?php
/**
 * FloorTag – Live-Erfassungen am Account (Beta, nur für freigeschaltete Accounts, siehe lib/features.php)
 *
 * live.html speichert je Spiel und Gerät eine Live-Datei (Uhrzeit der Tipps, keine Personen). Angemeldet geht sie
 * zusätzlich an den Account, damit die Spielansicht auf einem anderen Gerät bzw. in Safari statt der
 * Home-Bildschirm-App sie findet. Jedes Gerät schreibt nur seine eigene Zeile (Kennung device), also kein Zusammenführen.
 * ft_live_clean prüft dasselbe wie cleanLive in js/livesync.js; ändert sich das Format, beide Stellen ändern.
 * Logik ohne HTTP; Schnittstelle api/live.php.
 */

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/features.php';

const LIVE_KEYS = ['shot' => ['on', 'off', 'blocked', 'goal'], 'faceoff' => ['home', 'guest'], 'turnover' => null,
    'free_hit' => null, 'counter' => null, 'penalty_shot' => null, 'empty_net' => null, 'powerplay' => null, 'mark' => null];
const LIVE_NEUTRAL = ['mark']; // ohne Team (Szene markieren)
const LIVE_PHASES = ['empty_net', 'powerplay']; // mit Ende (Torhüter raus, Überzahl)
const LIVE_TAGS_MAX = 3000;
const LIVE_GAMES_MAX = 300;   // Erfassungen je Account
const LIVE_BYTES_MAX = 400000;

final class FtLiveError extends RuntimeException {
    public function __construct(string $message, public int $status = 400) { parent::__construct($message); }
}

// Uhrzeit in Epoch-ms (ganze Zahl bleibt ganze Zahl), sonst null
function ft_live_time(mixed $x): int|float|null { return (is_int($x) || is_float($x)) && $x > 0 && $x < 1e14 ? $x : null; }

// Live-Datei prüfen und auf die bekannten Felder kürzen; null, wenn es keine ist
function ft_live_clean(mixed $raw): ?array {
    if (!is_array($raw) || ($raw['v'] ?? null) !== 1 || !is_int($raw['game'] ?? null) || $raw['game'] <= 0) return null;
    $device = $raw['device'] ?? '';
    if (!is_string($device) || !preg_match('/^[a-z0-9]{1,12}$/', $device)) return null; // ohne Kennung keine Zeile
    $periods = [];
    foreach (is_array($raw['periods'] ?? null) ? $raw['periods'] : [] as $p) {
        $start = ft_live_time($p['start'] ?? null);
        if (!is_array($p) || !is_int($p['period'] ?? null) || $p['period'] < 1 || $p['period'] > 5 || $start === null || isset($periods[$p['period']])) continue;
        $end = ft_live_time($p['end'] ?? null);
        $periods[$p['period']] = ['period' => $p['period'], 'start' => $start, 'end' => $end !== null && $end >= $start ? $end : null];
    }
    ksort($periods);
    $tags = []; $seen = []; $seq = is_int($raw['seq'] ?? null) && $raw['seq'] >= 0 ? $raw['seq'] : 0;
    foreach (is_array($raw['tags'] ?? null) ? $raw['tags'] : [] as $t) {
        if (!is_array($t) || !is_string($t['key'] ?? null) || !array_key_exists($t['key'], LIVE_KEYS)) continue;
        $id = $t['id'] ?? null; $at = ft_live_time($t['at'] ?? null); $team = $t['team'] ?? null; $out = LIVE_KEYS[$t['key']];
        $neutral = in_array($t['key'], LIVE_NEUTRAL, true);
        if (!is_string($id) || !preg_match('/^l(\d{1,6})$/', $id, $m) || isset($seen[$id]) || $at === null || (!$neutral && !in_array($team, ['home', 'guest'], true))) continue;
        if ($out !== null && !in_array($t['outcome'] ?? null, $out, true)) continue;
        if ($t['key'] === 'faceoff' && $t['outcome'] !== $team) continue;
        $tag = ['id' => $id, 'key' => $t['key'], 'team' => $neutral ? null : $team, 'outcome' => $out !== null ? $t['outcome'] : null, 'at' => $at];
        if (in_array($t['key'], LIVE_PHASES, true)) { $end = ft_live_time($t['end'] ?? null); $tag['end'] = $end !== null && $end >= $at ? $end : null; }
        $tags[] = $tag; $seen[$id] = true; $seq = max($seq, (int) $m[1]);
        if (count($tags) > LIVE_TAGS_MAX) throw new FtLiveError('Zu viele Tags in der Live-Datei.', 413);
    }
    $clock = $raw['clockOffset'] ?? 0;
    return ['v' => 1, 'game' => $raw['game'], 'device' => $device, 'role' => 'all',
        'clockOffset' => (is_int($clock) || is_float($clock)) && abs($clock) < 864e5 ? $clock : 0,
        'periods' => array_values($periods), 'tags' => $tags, 'seq' => $seq];
}

function ft_live_require(PDO $db, int $userId): void {
    if (!ft_has_feature($db, $userId, 'live')) throw new FtLiveError('Die Live-Erfassung ist für deinen Account nicht freigeschaltet.', 403);
}

// Eigene Erfassung eines Geräts speichern (ersetzt die vorige dieses Geräts). Gibt die gespeicherte Fassung zurück.
function ft_live_put(PDO $db, int $userId, mixed $raw): array {
    ft_live_require($db, $userId);
    $live = ft_live_clean($raw);
    if ($live === null) throw new FtLiveError('Das ist keine Live-Datei von FloorTag.');
    $json = json_encode($live, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (strlen($json) > LIVE_BYTES_MAX) throw new FtLiveError('Die Live-Datei ist zu groß.', 413);
    return ft_transaction($db, function (PDO $db) use ($userId, $live, $json): array {
        $st = $db->prepare('SELECT COUNT(*) FROM live_captures WHERE user_id = ? AND game_id = ? AND device = ?');
        $st->execute([$userId, $live['game'], $live['device']]);
        $args = [$json, count($live['tags']), ft_now(), $userId, $live['game'], $live['device']];
        if ((int) $st->fetchColumn()) {
            $db->prepare('UPDATE live_captures SET data_json = ?, tags = ?, updated = ? WHERE user_id = ? AND game_id = ? AND device = ?')->execute($args);
        } else {
            $n = $db->prepare('SELECT COUNT(*) FROM live_captures WHERE user_id = ?');
            $n->execute([$userId]);
            if ((int) $n->fetchColumn() >= LIVE_GAMES_MAX) throw new FtLiveError('Du hast schon ' . LIVE_GAMES_MAX . ' Live-Erfassungen am Account. Lösch alte, bevor du neue hochlädst.', 409);
            $db->prepare('INSERT INTO live_captures (data_json, tags, updated, user_id, game_id, device) VALUES (?, ?, ?, ?, ?, ?)')->execute($args);
        }
        return ['device' => $live['device'], 'updated' => $args[2], 'data' => $live];
    });
}

// Alle Erfassungen eines Spiels: [{ device, updated, data }], neueste zuerst
function ft_live_get(PDO $db, int $userId, int $gameId): array {
    ft_live_require($db, $userId);
    $st = $db->prepare('SELECT device, updated, data_json FROM live_captures WHERE user_id = ? AND game_id = ? ORDER BY updated DESC');
    $st->execute([$userId, $gameId]);
    return array_map(fn($r) => ['device' => $r['device'], 'updated' => $r['updated'], 'data' => json_decode($r['data_json'], true)], $st->fetchAll());
}

// Übersicht ohne Inhalte: [{ game, device, tags, updated }]
function ft_live_list(PDO $db, int $userId): array {
    ft_live_require($db, $userId);
    $st = $db->prepare('SELECT game_id, device, tags, updated FROM live_captures WHERE user_id = ? ORDER BY updated DESC');
    $st->execute([$userId]);
    return array_map(fn($r) => ['game' => (int) $r['game_id'], 'device' => $r['device'], 'tags' => (int) $r['tags'], 'updated' => $r['updated']], $st->fetchAll());
}

function ft_live_delete(PDO $db, int $userId, int $gameId, string $device): bool {
    $st = $db->prepare('DELETE FROM live_captures WHERE user_id = ? AND game_id = ? AND device = ?');
    $st->execute([$userId, $gameId, $device]);
    return $st->rowCount() > 0;
}

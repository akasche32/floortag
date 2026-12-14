<?php
/**
 * FloorTag – Live-Erfassungen am Account (Logik in lib/live.php), nur für freigeschaltete Accounts
 *
 * GET  api/live.php                                  → { captures: [{ game, device, tags, updated }] }
 * GET  api/live.php?spiel=58668                      → { captures: [{ device, updated, data }] }
 * POST api/live.php { action: "put", data }          → { capture: { device, updated, data } }   eigene Erfassung des Geräts
 * POST api/live.php { action: "delete", game, device } → { deleted: true|false }
 * Nur angemeldet (401) und freigeschaltet (403), POST nur mit Content-Type application/json, höchstens 60 Schreibvorgänge
 * pro Minute und Account.
 */

require_once __DIR__ . '/lib/auth.php';
require_once __DIR__ . '/lib/live.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function respond(int $status, array $data): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

try {
    $db = ft_db();
} catch (Throwable $e) {
    error_log('FloorTag live: Datenbank nicht erreichbar: ' . get_class($e) . ' ' . $e->getMessage());
    respond(503, ['error' => 'Die Live-Erfassung am Account ist gerade nicht erreichbar.']);
}

try {
    $user = ft_session_user($db, (string) ($_COOKIE['ft_session'] ?? ''));
    if (!$user) respond(401, ['error' => 'Bitte melde dich an.']);
    $uid = (int) $user['id'];
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'GET') {
        $game = (string) ($_GET['spiel'] ?? '');
        if ($game === '') respond(200, ['captures' => ft_live_list($db, $uid)]);
        if (!ctype_digit($game)) respond(400, ['error' => 'Ungültige Spiel-ID.']);
        respond(200, ['captures' => ft_live_get($db, $uid, (int) $game)]);
    }
    if ($method !== 'POST') respond(405, ['error' => 'Nur GET und POST sind erlaubt.']);
    if (!str_starts_with(strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? '')), 'application/json')) respond(415, ['error' => 'Nur JSON wird angenommen.']);
    $in = json_decode((string) file_get_contents('php://input', false, null, 0, LIVE_BYTES_MAX * 2), true);
    if (!is_array($in)) respond(400, ['error' => 'Ungültige Anfrage.']);
    if (!ft_take_budget($db, "live:$uid", 60)) respond(429, ['error' => 'Zu viele Änderungen auf einmal. Versuch es gleich noch einmal.']);
    switch ($in['action'] ?? null) {
        case 'put':
            respond(200, ['capture' => ft_live_put($db, $uid, $in['data'] ?? null)]);
        case 'delete':
            ft_live_require($db, $uid);
            respond(200, ['deleted' => ft_live_delete($db, $uid, (int) ($in['game'] ?? 0), (string) ($in['device'] ?? ''))]);
        default:
            respond(400, ['error' => 'Ungültige Anfrage.']);
    }
} catch (FtLiveError $e) {
    respond($e->status, ['error' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('FloorTag live: ' . get_class($e) . ' ' . $e->getMessage());
    respond(500, ['error' => 'Da ist etwas schiefgegangen. Versuch es später noch einmal.']);
}

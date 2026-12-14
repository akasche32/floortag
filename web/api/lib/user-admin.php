<?php
/**
 * FloorTag – Funktionen für Accounts freischalten (nur Betreiber, per SSH im Ordner api/; lib/ ist per .htaccess gesperrt)
 *
 *   php lib/user-admin.php grant <Adresse> live    Live-Erfassung freischalten (Account muss existieren)
 *   php lib/user-admin.php revoke <Adresse> live   Freischaltung zurücknehmen
 *   php lib/user-admin.php list                    alle Freischaltungen
 */

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require_once __DIR__ . '/features.php';

$db = ft_db();
[$cmd, $email, $feature] = [$argv[1] ?? '', $argv[2] ?? '', $argv[3] ?? ''];
try {
    switch ($cmd) {
        case 'grant':
            echo ft_feature_grant($db, $email, $feature) ? "„{$feature}“ für $email freigeschaltet.\n" : "„{$feature}“ war für $email schon freigeschaltet.\n";
            break;
        case 'revoke':
            echo ft_feature_revoke($db, $email, $feature) ? "„{$feature}“ für $email zurückgenommen.\n" : "„{$feature}“ war für $email nicht freigeschaltet.\n";
            break;
        case 'list':
            $list = ft_feature_list($db);
            if (!$list) echo "Keine Freischaltungen.\n";
            foreach ($list as $r) echo "{$r['feature']}  {$r['email']}  seit {$r['created']}\n";
            break;
        default:
            fwrite(STDERR, "Aufruf: php lib/user-admin.php grant <Adresse> <Funktion> | revoke <Adresse> <Funktion> | list\nFunktionen: " . implode(', ', FT_FEATURES) . "\n");
            exit(1);
    }
} catch (InvalidArgumentException $e) {
    fwrite(STDERR, $e->getMessage() . "\n");
    exit(1);
}

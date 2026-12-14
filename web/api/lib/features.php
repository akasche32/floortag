<?php
/**
 * FloorTag – Funktionen für freigeschaltete Accounts (Beta)
 *
 * Manche Funktionen gibt es zuerst nur für einzelne Accounts, z. B. die Live-Erfassung („live“). Das ist ein
 * Funktionsschalter, kein Schutz: Die Oberfläche läuft im Browser und ihr Code ist öffentlich. Was am Server liegt,
 * prüft der Server selbst (ft_has_feature).
 * Verwaltung durch den Betreiber per SSH: lib/user-admin.php. Logik ohne HTTP; api/auth.php liefert die Liste mit.
 */

require_once __DIR__ . '/db.php';

const FT_FEATURES = ['live'];

function ft_features(PDO $db, int $userId): array {
    $st = $db->prepare('SELECT feature FROM user_features WHERE user_id = ? ORDER BY feature');
    $st->execute([$userId]);
    return array_values(array_filter($st->fetchAll(PDO::FETCH_COLUMN), fn($f) => in_array($f, FT_FEATURES, true)));
}

function ft_has_feature(PDO $db, int $userId, string $feature): bool {
    return in_array($feature, ft_features($db, $userId), true);
}

// Account zur Adresse oder null; die Adresse wird wie bei der Anmeldung klein geschrieben
function ft_feature_user(PDO $db, string $email): ?int {
    $st = $db->prepare('SELECT id FROM users WHERE email = ?');
    $st->execute([strtolower(trim($email))]);
    $id = $st->fetchColumn();
    return $id === false ? null : (int) $id;
}

// Freischalten: true, wenn neu freigeschaltet, false, wenn schon freigeschaltet. Unbekannte Funktion bzw. Adresse wirft.
function ft_feature_grant(PDO $db, string $email, string $feature): bool {
    if (!in_array($feature, FT_FEATURES, true)) throw new InvalidArgumentException("Unbekannte Funktion: $feature");
    $uid = ft_feature_user($db, $email);
    if ($uid === null) throw new InvalidArgumentException("Kein Account mit dieser Adresse. Die Person muss sich erst einmal anmelden.");
    if (ft_has_feature($db, $uid, $feature)) return false;
    $db->prepare('INSERT INTO user_features (user_id, feature, created) VALUES (?, ?, ?)')->execute([$uid, $feature, ft_now()]);
    return true;
}

// Zurücknehmen: true, wenn es freigeschaltet war
function ft_feature_revoke(PDO $db, string $email, string $feature): bool {
    $uid = ft_feature_user($db, $email);
    if ($uid === null) return false;
    $st = $db->prepare('DELETE FROM user_features WHERE user_id = ? AND feature = ?');
    $st->execute([$uid, $feature]);
    return $st->rowCount() > 0;
}

// Alle Freischaltungen für die Verwaltung: [{ email, feature, created }]
function ft_feature_list(PDO $db): array {
    return $db->query('SELECT u.email, f.feature, f.created FROM user_features f JOIN users u ON u.id = f.user_id ORDER BY f.feature, u.email')->fetchAll();
}

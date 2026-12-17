# Testdurchlauf Live-Erfassung und „Wie live erfassen“

Stand 17.12.2026. Ziel: Fehler finden, bevor die Live-Erfassung in der Halle läuft und weitere Beta-Accounts sie bekommen. Reihenfolge von bequem (zu Hause, mit Video) bis echt (Halle). Jeder Block dauert etwa 10–20 Minuten.

## Vorbereitung

- Account mit Freischaltung `live` (`php lib/user-admin.php list` im Ordner `api/`).
- Geräte: iPhone (Safari und, falls angelegt, Home-Bildschirm-App), iPad, Mac.
- Ein Spiel mit YouTube-Video und gesetzten Drittelgrenzen (Sync). Ideal eins mit Penaltytor im Saisonmanager, um „verwandelt“ zu sehen; sonst geht 58668 (dort gibt es keins, alle Penaltys werden „nicht verwandelt“).
- Fehler gleich notieren (Vorlage unten), am besten mit Bildschirmfoto.

## A · „Wie live erfassen“ auf dem iPad (zu Hause)

1. Spiel öffnen, Modus Analyse, YouTube-Video laden. Über der Tag-Leiste steht „Wie live erfassen“. Ohne Anmeldung darf der Knopf nicht da sein.
2. „Wie live erfassen“ tippen. **Quer:** Video links, Knöpfe rechts, nichts muss gescrollt werden. **Hochkant:** Video oben, Knöpfe darunter, alles sichtbar.
3. Video laufen lassen, je Team jeden Knopf einmal tippen. Erwartet: kurze Meldung mit Text und Videozeit, Zählung im Team ändert sich, oben stehen Drittel und Spielzeit (bzw. „Drittel noch nicht gesetzt“).
4. „Torhüter raus“ (klein neben dem Namen) an und wieder aus. Erwartet: orange, Text „Torhüter wieder drin“, danach wieder normal.
5. „Penalty“ tippen: im Drittel „nicht verwandelt“ bzw. bei einem Penaltytor in der Nähe „verwandelt“. In der Pause bleibt das Ergebnis offen.
5a. Zu einer Strafe spulen, „Überzahl“ beim Team mit mehr Spielern tippen, sobald wieder gespielt wird. Erwartet: Meldung „Überzahl … ab hier“ mit der Strafe, der Knopf leuchtet „Überzahl läuft“, beim Gegner steht „Unterzahl“. Nach „Fertig“ zeigt die Zeile der Strafe den gesetzten Beginn. „Überzahl“ ohne passende Strafe: Hinweis, nichts ändert sich.
6. „Szene markieren“: Meldung „Szene markiert“, in der Tag-Liste ohne Team.
7. „Rückgängig“ mehrmals: nimmt der Reihe nach zurück, am Ende ausgegraut.
7a. Zeitleiste unter dem Video: Marken erscheinen sofort, „erfasst bis“ wächst mit. „2. Drittel“ springt kurz vor den Anpfiff, „Weiter bei …“ zum letzten Tag, ein Tipp auf eine Marke kurz vor den Tag. Punkte des Heimteams liegen über der Linie, des Gastteams darunter. „Alle Spuren“ zeigt je Code eine Spur mit ◀ ▶ zum vorigen bzw. nächsten Tag, dazu Überzahl, Tore und Strafen. „Ganzes Video“ zeigt alle Drittel auf einer Leiste. Tipp auf einen Punkt öffnet darunter den Trimm-Editor: Griff ziehen, „Beginn hier“, „Standard“; die Szene ändert sich in der Tag-Liste bzw. im Export mit. Seite neu laden und Relive wieder öffnen, ohne das Video zu starten: Die gesetzten Tags stehen trotzdem auf der Leiste.
8. „Fertig“ (bzw. Esc an der Tastatur): normale Ansicht, im Reiter „Tags“ stehen alle Tipps an der richtigen Stelle. Zwei, drei Tags anklicken: Springt das Video an die erwartete Szene?
9. Modus Sync und zurück, Seite neu laden: Tags sind noch da, Relive ist zu.
10. Auf dem Mac dasselbe Spiel öffnen: Die Tags kommen über den Account an.

## B · Live-Seite als Probe (zu Hause, Video auf einem zweiten Bildschirm)

1. Auf dem iPhone `live.html` öffnen, Spiel-ID eingeben. Teamnamen stimmen, nichts ragt über den Rand.
2. Beim Anpfiff im Video „Anpfiff 1. Drittel“, dann eine Weile mittippen (alle Knöpfe, auch „Szene markieren“, „Penalty“ und bei einer Strafe im Video „Überzahl“ zu Beginn und Ende), dann „Ende 1. Drittel“.
3. In der Pause tippen: Meldung sagt „(in der Pause)“.
4. „Liste“: alle Tipps mit Uhrzeit, einen löschen. „Rückgängig“ nimmt auch Anpfiff und Ende zurück.
5. Statuszeile unten: „Am Account gesichert um …“.
6. **Ohne Netz:** Flugmodus an, ein paar Tipps. Erwartet: „Noch nicht am Account: kein Netz …“. Seite neu laden (immer noch Flugmodus): Seite startet, alle Tipps sind da. Flugmodus aus: Status springt auf „Am Account gesichert“.
7. Bildschirm bleibt an, solange die Seite offen ist (Wake Lock).
8. Falls angelegt: dasselbe in der Home-Bildschirm-App (eigener Speicher, Erfassung landet trotzdem am Account).

## C · Übernehmen in der Spielansicht (Mac)

1. Spiel aus B öffnen, Modus Analyse, Bereich „Live-Erfassung übernehmen“. Bei mehreren Erfassungen (Safari, App) erscheint die Auswahl.
2. Anpfiff je Drittel aus dem Sync bzw. „Jetzt setzen“. Vorschau der ersten Tags: Springen sie an die richtige Stelle? Wenn alle gleich daneben liegen: Feinversatz ±1 s.
3. „Tags übernehmen“: Anzahl stimmt, Pausen-Tags fehlen (so gewollt), Penaltys haben ein Ergebnis, markierte Szenen kein Team, die Meldung nennt gesetzte Überzahl-Beginne (Zeile der Strafe prüfen). „Rückgängig“ in der Meldung testen.
4. Einen übernommenen Tag nachbearbeiten (Spieler, Ort), dann noch einmal übernehmen: Der Nachtrag bleibt, es entstehen keine doppelten Tags.
5. Statistik und Export (CSV) kurz ansehen: Freischläge, Konter, Penaltys tauchen auf.

## D · Echtes Spiel in der Halle

1. Vorher zu Hause `live.html` mit dem Spiel einmal mit Netz öffnen.
2. In der Halle ohne bzw. mit schlechtem Netz starten, ganzes Spiel mittippen.
3. Notieren: Was hat gefehlt, was war zu klein, wo hat man sich vertippt, wie oft war „Rückgängig“ nötig, Akku nach dem Spiel.
4. Danach C mit dem echten Video.

## E · Nebenbei prüfen

- Kopfzeile auf dem iPhone: nichts ragt über den Rand (Spielansicht, Übersicht, Szenen, Mein FloorTag).
- Hell- und Dunkelmodus auf beiden Geräten.
- Anleitung („?“) im Modus Analyse: Schritte „Wie live erfassen“ und „Live-Erfassung übernehmen“ erscheinen, „Zeigen“ springt an die Stelle.

## Fehler notieren

```
Gerät / Browser:   (z. B. iPad Air, Safari, quer)
Seite und Adresse: (z. B. Spielansicht ?spiel=58668, Modus Analyse)
Schritte:          (Block und Nummer, z. B. A5, dann was genau getippt)
Erwartet:
Passiert:
Uhrzeit:           (hilft beim Abgleich mit der Live-Datei)
Bildschirmfoto:    ja / nein
```

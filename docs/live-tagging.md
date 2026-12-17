# Live-Erfassung während des Spiels (Plan, Stand 11.12.2026)

Noch nicht umgesetzt. Idee: Während des Spiels werden auf dem Handy Ereignisse getippt, nach dem Spiel werden sie mit dem Video abgeglichen und landen als Tags in der Tag-Ebene. Nebenbei entsteht fast der ganze Sync.

## Entscheidungen

- **Erste Version ohne Spielerdaten.** Live zählt nur, *wann* etwas passiert ist und mit welchem Ergebnis (z. B. Schuss aufs Tor, daneben, geblockt). Spieler, Ort und alles Weitere kommen in der Nachbearbeitung über den vorhandenen Nachtrag dazu.
- **Uhrzeit statt Spielzeit.** Jeder Live-Tag trägt die Uhrzeit des Geräts (Epoch-ms, nie lokale Zeit). Live kennt man die Spielzeit nicht verlässlich (Uhr wird gestoppt, ist oft nicht sichtbar). Uhrzeit und Video laufen beide in Echtzeit, also gilt innerhalb eines durchgehenden Videoabschnitts `Videozeit = Uhrzeit + Versatz`.
- **Ein Anker pro Drittel** (der getippte Anpfiff). Mehr braucht es nur bei Sprüngen im Video (Streamabbruch, geschnittene Pausen). Anker an jedem Bully bringen nichts, eine Gerätuhr driftet über ein Spiel nur um Millisekunden.
- **Live-Ebene pro Spiel, nicht pro Video.** Beim Tippen ist das Video noch unbekannt. Die Rohdaten bleiben erhalten, dieselbe Erfassung lässt sich auf mehrere Videos anwenden (Livestream, geschnittenes VOD, zweite Kamera).
- **Grundsatz des Tag-Standards gilt auch live:** jede Szene einmal, aus Sicht des handelnden Teams. Ein Save wird nicht getippt, er ist ein Schuss „aufs Tor“ des Gegners (Gegenperspektive entsteht im Export).

## Freischaltung für Beta-Tester

**Gebaut 14.12.2026 (Schritt 4a):** Migration 13 mit Tabelle `user_features` (Account, Funktion, Datum), Logik in `web/api/lib/features.php` (`FT_FEATURES = ['live']`, `ft_features`, `ft_has_feature`, `ft_feature_grant`/`_revoke`/`_list`), Verwaltung per SSH im Ordner `api/`: `php lib/user-admin.php grant <Adresse> live | revoke <Adresse> live | list` (der Account muss existieren, also sich einmal angemeldet haben). `api/auth.php` liefert `features` am Account mit; fällt mit dem Account weg. In der Oberfläche `web/js/features.js` (`hasFeature`): Die Liste wird unter `floortag-features` gemerkt und gilt, wenn der Server nicht erreichbar ist (Halle ohne Netz); antwortet er, gilt seine Antwort, abgemeldet heißt keine. Freigeschaltet: `live.html` (sonst Hinweis mit „Anmelden“), Bereich „Live-Erfassung übernehmen“ immer im Modus Analyse (ohne Live-Datei mit „Live erfassen“ und „Live-Datei laden“), Block „Live erfassen (Beta)“ auf `mein.html`. Tests in `npm run test:db`, `npm run test:proxy` und `tests/features.test.js`; im eingebauten Browser mit einem Account geprüft (gesperrt, freischalten, zurücknehmen). Der Start ohne Netz lässt sich erst mit dem Service Worker echt prüfen. Gewählt: Freischaltung je Account, nicht je Team.

Ursprünglicher Plan:

- Die Live-Erfassung gibt es zuerst nur für freigeschaltete Accounts. Bisher kennt das Backend nur Rollen im Team (`trainer`, `member`), keine Rechte am Account.
- Vorschlag: Tabelle `user_features` (Account, Funktion wie `live`, Datum; neue Migration), Verwaltung durch den Betreiber per SSH wie bei der Community (`php lib/user-admin.php grant <Adresse> live | revoke … | list`). `api/auth.php` liefert die freigeschalteten Funktionen mit (`features: ['live']`), die Oberfläche zeigt Einstieg und Live-Seite nur dann.
- Alternative: Freischaltung je Team, dann bekommen alle Mitglieder eines Beta-Teams die Funktion. Bequemer für Vereine, aber weniger genau. Beides lässt sich kombinieren (Account oder eines seiner Teams).
- **Ehrlich bleiben:** Der Code ist öffentlich und läuft im Browser, eine Sperre nur in der Oberfläche lässt sich umgehen. Das ist für eine Beta in Ordnung (Funktionsschalter, kein Schutz). Was am Server liegt (Abgleich der Live-Ebene mit dem Account), prüft der Server selbst.
- Ohne Account gibt es die Live-Erfassung in der Beta nicht. Das passt, weil der Abgleich über den Account ohnehin der sichere Weg ist (iOS-Falle, siehe unten).

## Relive: im Video tippen wie live

- Gleiche Oberfläche wie live, aber neben dem laufenden YouTube-Video (Modus Analyse, z. B. „Wie live erfassen“). Video groß, darunter bzw. daneben die großen Knöpfe, nichts zum Nachtragen.
- Einfacher als live: Die Tags bekommen gleich die **Videozeit**, ein Abgleich entfällt. Tempo und Pause sind egal, gespeichert wird direkt in der Tag-Ebene.
- Nutzen: schnelles Erfassen in einem Durchgang statt Szene für Szene, Üben für Erfasser vor dem ersten echten Einsatz, und Beta-Tester können die Live-Oberfläche ohne laufendes Spiel ausprobieren.
- Reihenfolge: Relive zuerst bauen. Die Oberfläche ist dieselbe, ohne die Schwierigkeiten mit Uhrzeit, Offline-Betrieb und Abgleich. Live kommt dann als zweiter Zeitgeber dazu.
- Optional „Uhr ausblenden“: Videozeit und Spielstand des Streams verdecken, damit sich Relive wie live anfühlt. Nur für Übungszwecke, eher später.

### Umsetzung (gebaut 15.12.2026)

- Anders als geplant nach der Live-Seite gebaut. Die Knöpfe stecken jetzt in `web/js/livepad.js` (Markup, Texte, Zählung, ohne DOM; Tests `tests/livepad.test.js`) und werden von `live.html` und der Spielansicht genutzt.
- Spielansicht, Modus Analyse: „Wie live erfassen“ über der Tag-Leiste (`#reliveEntry`), Logik in `web/js/relive.js`. Nur für freigeschaltete Accounts, nicht in der geteilten Ansicht, nur mit Video. Jeder Tipp wird über `addTag` sofort ein Tag an der Videozeit (Torhüter raus als Phase, zweiter Tipp beendet sie), gespeichert wie jeder andere Tag. „Rückgängig“ (letzte 30, nur solange Relive offen ist), Zählung je Team für das Drittel an der aktuellen Stelle, Anzeige von Drittel und geschätzter Spielzeit. „Fertig“ oder Esc beendet; Wechsel des Modus bzw. des Spiels auch.
- Layout (`body.relive`): rechte Spalte, Videozeile, Zeitleiste, Tag- und Schuss-Leiste ausgeblendet. Quer ab 760 px Video links, Knöpfe rechts, beide fest im Bild. Hochkant bleibt das Video oben stehen, darunter die Knöpfe; ab 700 px Breite (Tablet hochkant) kompakt mit allen Schüssen in einer Reihe, damit Video und Knöpfe ohne Scrollen passen. Geprüft im eingebauten Browser bei 1180 × 820, 1024 × 768, 768 × 1024 und 390 × 844, hell und dunkel. Auf echtem iPad noch nicht.
- Noch offen: „Uhr ausblenden“.

### Weitere Knöpfe (15.12.2026)

- Grundsatz: Live-Tags sind vor allem eine **zeitliche Merkhilfe**. Orte (Bully, Freischlag, Schuss) trägt man hinterher in der Spielansicht nach, live kostet jeder zweite Tipp zu viel Aufmerksamkeit.
- Dazu gekommen je Team: **Freischlag** (`free_hit`, ohne Ort) und **Konter** (`counter`); unter beiden Teams **„Szene markieren“** (neuer Katalog-Code `mark`, ohne Team). Bully bleibt „Bully gewonnen“ je Team, verloren ist der Tipp beim Gegner.
- Je Team zwei Gruppen: Schuss (4 Knöpfe) und Spiel (Bully gewonnen, Ballgewinn, Freischlag, Konter), dazu Torhüter raus. Feste Trennstellen (`&shy;`) halten die Knöpfe auf 375 px breiten Handys in der Spalte.
- **Penalty** je Team (`penalty_shot`, dazu gekommen 15.12.2026): Live wird nur „Penalty“ getippt, ohne Ergebnis. Der Saisonmanager kennt nur verwandelte Penaltys (Tor mit `goal_type` „penalty…“). Beim Übernehmen und in „Wie live erfassen“ gilt deshalb: Penaltytor desselben Teams im selben Abschnitt höchstens 30 s Spielzeit daneben → verwandelt, sonst nicht verwandelt (`penaltyOutcome`, `smPenaltyOutcome` in `tags.js`; Spielzeit statt Videozeit, weil die Uhr beim Penalty steht). Ohne Abschnitt und im Penaltyschießen bleibt das Ergebnis offen. So landen auch verschossene Penaltys in Statistik und Kapiteln.
- „Torhüter raus“ ist selten und steht deshalb klein als Schalter neben dem Teamnamen; die Gruppe „Spiel“ hatte fünf Knöpfe (seit 17.12.2026 sechs mit „Überzahl“) (Penalty über die ganze Breite, auf dem Tablet hochkant alle fünf in einer Reihe).
- Server und Browser prüfen die neuen Schlüssel gleich (`LIVE_KEYS` in `livesync.js` und `lib/live.php`, gemeinsamer Fall in `fixtures/live-clean.json`).

### Überzahl (17.12.2026)

- Wunsch: eine Zeitspanne markieren, in der ein Team in Über- bzw. Unterzahl spielt. Über- und Unterzahl berechnet FloorTag aber schon aus den Strafen im Saisonmanager (`phases.js`, Regeln wie im Dashboard). Unsicher ist nur, wann nach dem Pfiff wirklich wieder gespielt wird (bisher geschätzt, Durchschnitt der gesetzten Abstände bzw. 45 s).
- Deshalb wird der Knopf **„Überzahl“** (`powerplay`, Phase) kein eigener Tag. Er setzt den Spielbeginn nach der passenden Strafe des Gegners (`state.ppStart`); so gibt es Über- und Unterzahl nicht doppelt (berechnet und getippt), und Szenen, Kapitel und Export sitzen ohne Schätzung.
- Passende Strafe: gegen den Gegner, höchstens 2 s nach dem Tipp gepfiffen, Tipp vor dem Ende der Überzahl laut Strafen (auch über 5:3 → 5:4 hinweg); von mehreren die letzte. Das getippte Ende wird nur geprüft (Hinweis ab 15 s Abweichung), die Strafen bleiben verbindlich.
- Live (`live.html`): wie „Torhüter raus“, zweiter Tipp beendet, beim Gegner steht „Unterzahl“ (Tipp dort ändert nichts). Relive: der Tipp setzt den Beginn sofort; der Knopf leuchtet, solange die Überzahl nach gesetztem Beginn läuft.
- 6 gegen 5 hält weiterhin „Torhüter raus“ fest (fließt in die Spielstärke ein).
- Vorgemerkt (17.12.2026): Ende der Überzahl trimmen. Beginn ist `state.ppStart`, das Ende rechnet `phases.js` aus Strafen und Toren über die Spielzeit. Eine Korrektur (`ppEnd`, Sync-Ebene) bräuchte auch die Spielstärke; erst bauen, wenn Tests zeigen, dass das berechnete Ende oft danebenliegt. Kurze Tags und „Torhüter raus“ lassen sich seit 17.12.2026 trimmen (`trim.js`).

### Idee: Ort und Folge verbinden (noch nicht geplant)

- Orte auf dem Spielfeld markieren wie beim Schussort, auch für Freischläge (und Bullys). Dann eine Linie vom Ort zu dem, was daraus wurde, z. B. Freischlag in der Ecke → Schuss von hier → Tor. Ergibt Ketten aus Tags (Standard → Abschluss) und eine Auswertung, welche Freischläge zu Schüssen führen.
- Offene Fragen: Verknüpfung als Feld am Folge-Tag (z. B. `from: <Tag-ID>`) oder automatisch über die Zeit (Schuss innerhalb von n Sekunden nach dem Freischlag desselben Teams); Darstellung auf dem Schussfeld; Export der Ketten.
- Eigene Tag-Panels je Fokus (Schüsse, Standards, Umschalten) wären die Grundlage, um live nur die Knöpfe eines Fokus zu zeigen.

## Schüsse aus dem Saisonmanager (Stand 11.12.2026)

Geprüft am 11.12.2026 an Spiel 58845 (1. FBL Herren) im Browser und im Quellcode des Saisonmanagers (öffentlich, `floorballdeutschland/saisonmanager-api`, Stand v2.13.1).

### Der Saisonmanager macht im Tablet-Modus schon fast das, was wir planen

- Im **Tablet-Modus** tippt das Sekretariat jeden Schuss an (Tabelle `game_shots`, Uhrzeit `tapped_at`), dazu „vorgemerkte Szenen“ (`kind: 'mark'`) und Pfostentreffer (`result: 'post'`). Tore werden mit ihrem Schuss verknüpft.
- Die Videozeit rechnet er **über die Uhrzeit**, genau wie unser Plan (`app/services/stream_timeline.rb`): `Videozeit = tapped_at − Streamstart + Versatz`. Der Streamstart ist `actualStartTime` von YouTube, gespeichert von einem eigenen Stream-Wächter. Der Versatz (Bild läuft der Halle 10–30 s hinterher) wird pro Übertragung **kalibriert**: Jemand stoppt das Video an der richtigen Stelle einer Szene, daraus ergibt sich `offset_seconds`. Ohne Kalibrierung gilt 0.
- Spiele ohne Tablet haben nur `added_at` der Ereignisse, das liegt 1,5 bis über 3 Minuten hinter dem Tor und taugt laut Saisonmanager nicht für Szenen. Deshalb gibt es Highlights nur für Tablet-Spiele.
- `tablet_capture` (Bool) und `tablet_shots_complete` (Bool oder `null`) stehen in `games/{id}.json`. In der 2. FBL war die Tablet-Erfassung in keinem gespeicherten Spiel an, in der 1. FBL teils (58845, 58879).

### Zwei Endpunkte

- **`games/{id}/highlights.json`** (öffentlich mit API-Key, kein Zusatzpaket nötig, 404 ohne Tablet): `video_id`, `calibrated` und Szenen mit `kind` (`goal`, `mark`, `post`), `start`/`end` in Videosekunden (20 s), Team, Abschnitt, Spielzeit, Stand, Schütze und Vorlage. Das Antippen liegt kalibriert 12 s nach `start`, unkalibriert 15 s danach. **Das ist ein fertiger Sync-Vorschlag für alle Tore** (und für Pfostentreffer und vorgemerkte Szenen als Tags).
- **`games/{id}/detailed_stats.json`** (braucht am API-Key das **Zusatzpaket `detailed_stats`**, wird laut Quellcode „individuell vereinbart und von Hand gesetzt“): `complete`, je Team und Drittel Summen (Schüsse, aufs Tor, daneben, geblockt, Pfosten, nach Spielstärke), Torhüter mit Saves und Fangquote, Spieler mit Schüssen, Freischläge mit Position und **jeder einzelne Schuss**: `team`, `period`, `result` (`goal`, `saved`, `missed`, `blocked`, `post`), `x`/`y` (0–1), `shooter`, `event_id` (bei Toren), `situation`, `strength`, `empty_net`, `extra_attacker`, `from_free_hit`, `from_penalty_shot`, `game_time`. Spiel 58845: 79 Schüsse.
- **Lücke:** Die Schüsse tragen weder `tapped_at` noch eine Videozeit, und `game_time` war in 58845 bei allen leer. Die Reihenfolge entspricht aber dem Antippen (sortiert nach `tapped_at`). Ins Video setzen lassen sich also nur Tore (über `highlights`), die übrigen Schüsse nur der Reihe nach.
- **Stand unseres Keys (geprüft 11.12.2026, Spiel 58845):** `highlights.json` liefert HTTP 200 (18 Szenen), `detailed_stats.json` HTTP 403 „Diese Daten sind für diesen API-Schlüssel nicht freigeschaltet.“ Das Zusatzpaket fehlt also, auch für den übergangsweise genutzten Dashboard-Key.
- Die Website selbst holt beides über eine anonyme Sitzung. FloorTag darf das nicht nachahmen, sondern geht über den eigenen Key und den Proxy.

### Was daraus folgt

1. **Zusatzpaket `detailed_stats` für den FloorTag-Key beantragen** (zusammen mit dem eigenen Key, siehe Saisonmanager-API in der CLAUDE.md). Dabei anfragen, ob `detailed_stats` je Schuss die Videosekunde (wie bei `highlights`) und vor allem `tapped_at` mitliefern kann; `tapped_at` hilft auch bei Vereinsstreams, die der Saisonmanager nicht kennt (siehe Bestandsaufnahme unten). Das rechnet der Saisonmanager für Pfosten und Marken schon, für alle Schüsse wäre es dieselbe Rechnung. Möglich als Issue im öffentlichen Repo.
2. **Highlights als Sync-Vorschlag** (gebaut 11.12.2026, siehe „Torszenen aus dem Saisonmanager“ in der CLAUDE.md): In Tablet-Spielen Torpositionen aus `highlights.json` vorschlagen (Antippen = `start` + 12 bzw. 15 s, minus wenige Sekunden bis zum Tor), nur wenn `video_id` zum geladenen Video passt. Unkalibriert mit Hinweis „ungefähr“. Proxy braucht dafür eine eigene, gecachte Abfrage.
3. **Schüsse aus dem Saisonmanager übernehmen:** Liefert der Saisonmanager Videozeiten je Schuss, werden die Schüsse direkt Tags (Code `shot`, Ergebnis `saved` → `on`, `missed` → `off`, `blocked`, `goal`; Pfosten als `off` mit Merkmal Pfosten; Position umrechnen auf `loc`). Ohne Videozeiten: **Relive mit Reihenfolge**. Man tippt im Video nur „Schuss“ pro Team, FloorTag ordnet der Reihe nach den nächsten Saisonmanager-Schuss dieses Teams zu und übernimmt Ergebnis, Schütze und Position; zwischen zwei Toren ist die Zahl der Schüsse bekannt, Abweichungen meldet die Ansicht.
4. **Abgrenzung:** In Tablet-Spielen ist das Live-Tippen von Schüssen in FloorTag doppelte Arbeit. Dort bleiben für die FloorTag-Live-Erfassung Bullys, Ballgewinne, Konter und „Szene merken“. Der eigentliche Platz der FloorTag-Live-Erfassung sind Spiele **ohne** Tablet: 2. FBL, Regionalligen, Jugend, Damen.
5. **Datenmodell angleichen:** Ergebnisse, Marken und Pfosten so benennen, dass sie sich 1:1 auf den Saisonmanager abbilden lassen (`mark` wie dort). Dann lassen sich beide Quellen zusammenführen.
6. **Abgleich unserer Live-Tags in Tablet-Spielen:** Die Torszenen aus `highlights.json` liefern Videozeiten, unsere live getippten Tore die Uhrzeit. Daraus ergibt sich der Versatz ohne eigenen Anker.
7. Statistik: `tablet_shots_complete` bzw. `complete` gilt wie der eigene Haken „Schüsse vollständig“; Vergleich „Saisonmanager: 52 Schüsse, getaggt: 48“.

### Synct der Saisonmanager das Video schon automatisch?

Für Tablet-Spiele **ja, für Tore, Pfosten und vorgemerkte Szenen**: über die Uhrzeit des Antippens und den Streamstart, auf wenige Sekunden genau nach der Kalibrierung. Für die übrigen Schüsse rechnet er nichts öffentlich aus. Für Spiele ohne Tablet nein.

**Einschränkung:** Nur für Übertragungen, die der Saisonmanager selbst kennt. Das sind die Livestreams über den YouTube-Kanal des Verbands, angelegt im Streaming-Bereich des Saisonmanagers (`StreamBroadcast`, gepflegt vom Stream-Wächter, `app/services/stream_watchdog.rb`). Nur für sie speichert er den Streamstart (`actualStartTime`) und die Länge der Aufzeichnung. Ein Link am Spiel auf einen Vereinskanal, Twitch o. Ä. reicht nicht: Dann liefert `highlights.json` `video_id: null` und keine Szenen, obwohl die Schüsse samt `tapped_at` intern vorliegen.

## Spiele mit Tablet-Erfassung (Bestandsaufnahme 11.12.2026)

Geprüft über den lokalen Proxy: alle 223 gespielten Spiele der Ligen von Floorball Deutschland der Saison (1. FBL Herren und Damen, 2. FBL Nord/West und Süd/Ost, FD-Pokal Herren und Damen; die Trophys hatten noch keine Spiele). **18 Spiele** mit Tablet, bei allen sind die Schüsse vollständig, **12** mit Torszenen, davon **4** kalibriert.

| Liga | gespielt | Tablet | mit Torszenen | kalibriert |
|---|---|---|---|---|
| 1. FBL Herren | 77 | 7 | 6 | 3 |
| 1. FBL Damen | 28 | 4 | 4 | 1 |
| 2. FBL Herren Süd/Ost | 24 | 3 | 2 | 0 |
| 2. FBL Herren Nord/West | 46 | 1 | 0 | 0 |
| FD-Pokal Herren | 46 | 1 | 0 | 0 |
| FD-Pokal Damen | 2 | 2 | 0 | 0 |

- **Mit Torszenen, kalibriert:** 58845 (Berlin Rockets – Blau-Weiß 96 Schenefeld, 18 Szenen), 58874 (DJK Holzbüttgen – Floor Fighters Chemnitz, 16), 58763 (Floorball BB United – Dümptener Füchse, Damen, 11), 58856 (Berlin Rockets – Floor Fighters Chemnitz, 7).
- **Mit Torszenen, nicht kalibriert:** 58849, 58868, 58879 (Heimspiele UHC Sparkasse Weißenfels, Herren), 58765, 58773 (Weißenfels, Damen), 58772 (Floorball BB United – MFBC Leipzig, Damen), 58962, 58975 (ESV Ingolstadt Schanzer Ducks). 58772, 58849, 58868 und 58879 sind gemessen (siehe unten).
- **Tablet, Video bekannt, aber keine Szenen:** 58869 (DJK Holzbüttgen – Unihockey Igels Dresden), kalibriert; vermutlich Tore nicht mit Schüssen verknüpft.
- **Tablet, Link am Spiel, aber keine Verbandsübertragung:** 58697 (TSV Tollwut Ebersgöns – ETV Piranhhas Hamburg II, 2. FBL Nord/West, YouTube-Livestream), 59663 und 63473 (Weißenfels im Pokal, YouTube), 58971 (USV Halle Saalebiber – FC Rennsteig Avalanche, Twitch).
- **Tablet ohne Link:** 59662 (Berlin Rockets – Blau-Weiß 96 Schenefeld, Pokal Damen).
- Das Tablet hängt am **Heimverein**: alle Tablet-Spiele sind Heimspiele von Weißenfels, Berlin Rockets, Holzbüttgen, BB United, Ingolstadt, Ebersgöns oder Halle.

**Folgerung:** Die Spiele mit Vereinsstream sind genau die Lücke, die FloorTag füllen kann. Liefert `detailed_stats` je Schuss `tapped_at`, rechnet FloorTag die Videozeit selbst: Streamstart über die YouTube Data API (`liveStreamingDetails.actualStartTime`, Key nur im Proxy) oder ohne API über einen Anker von Hand (ein gesetztes Tor ergibt den Versatz, wie bei den Live-Tags). Das ist das stärkste Argument für die Anfrage beim Saisonmanager (Punkt 1 oben).

## Messung: Torszenen gegen das Video (Spiele 58868, 58879, 58962 und 58845, 12.12.2026)

Gemessen auf der Live-Seite an der eingeblendeten Spieluhr: Videosekunde, in der die Uhr bei der Torzeit stehen bleibt (auf 1–2 s genau). Spalte „Abstand“ = Tor − Szenenbeginn aus `highlights.json`; das Antippen liegt ohne Kalibrierung bei Szenenbeginn + 15 s.

**Spiel 58868**

| Drittel | Tor (Spielzeit) | Szenenbeginn | Tor im Video | Abstand |
|---|---|---|---|---|
| 1 | 12:45 | 1571 | 1584 | +13 |
| 1 | 13:17 | 1669 | 1683 | +14 |
| 1 | 13:49 | 1739 | 1760 | +21 |
| 1 | 14:26 | 1825 | 1844 | +19 |
| 1 | 16:00 | 2016 | 2035 | +19 |
| 1 | 19:08 | 2305 | 2324 | +19 |
| 2 | 4:03 | 3329 | 3338 | +10 |
| 2 | 9:44 | 3948 | 3958 | +11 |
| 2 | 10:17 | 4072 | 4078 | +6 |
| 2 | 15:45 | 4585 | 4594 | +9 |
| 2 | 19:29 | 5132 | 5140 | +8 |
| 3 | 3:40 | 6133 | 6131 | −2 |
| 3 | 8:57 | 6620 | 6618 | −2 |

Nicht messbar: 2. Dr. 19:12 und 3. Dr. 10:33 (Uhr stand schon lange vor der Szene, vermutlich Unterbrechung davor).

Drittelgrenzen in 58868 (Videosekunden, an der Spieluhr gemessen 13.12.2026): 1. Drittel 607–2440, 2. Drittel 3040–5216, 3. Drittel 5860–7675. Mit diesen Grenzen und nur dem 1:0 gesetzt liegt FloorTags Schätzung über die Spielzeit (Interpolation) bei den übrigen Toren −67 bis +160 s daneben (im 2. Drittel stand die Uhr bei acht Toren und Strafen ungleich lange), die Saisonmanager-Szene nur −8 bis +15 s. Seit 13.12.2026 springt ein Klick auf ein offenes Tor deshalb zur Szene, und die Ereignisliste zeigt deren Zeit („Saisonmanager“ statt „geschätzt“); Kapitel, Export und Statistik rechnen weiter mit der Schätzung, bis das Tor gesetzt ist. Mit „Alle Tore setzen“ übernommene Tore galten bis dahin als von Hand gesetzt und bestimmten selbst den Versatz; seither merkt sich FloorTag ihre Herkunft, zählt sie nicht mit und bietet an, sie nach eigenen Toren neu zu setzen.

**Spiel 58879** (gleiche Halle und gleiche Übertragung)

| Drittel | Tor (Spielzeit) | Szenenbeginn | Tor im Video | Abstand |
|---|---|---|---|---|
| 1 | 14:48 | 1838 | 1859,5 | +21,5 |
| 1 | 17:36 | 2078 | 2099,5 | +21,5 |
| 1 | 17:51 | 2138 | 2158,5 | +20,5 |
| 2 | 0:20 | 2969 | 2975,5 | +6,5 |
| 2 | 14:18 | 4279 | 4274 | −5 (Tor 2 s nach Wiederanpfiff) |
| 3 | 1:50 | 5461 | 5461,3 | +0,3 |
| 3 | 5:18 | 5841 | 5841,4 | +0,4 |
| 3 | 9:55 | 6253 | 6246 | −7 |
| 3 | 10:56 | 6362 | 6364,3 | +2,3 |

Fehler der Vorschläge (Sekunden, negativ = zu früh), nachgerechnet mit `goalSuggestions`:

| | ohne gesetztes Tor, `STREAM_LAG` 20 | ohne gesetztes Tor, `STREAM_LAG` 0 | je Drittel das erste Tor gesetzt |
|---|---|---|---|
| 58868 | +10 bis +33 | −10 bis +13 | −8 bis +3 |
| 58879 | +10 bis +38 | −10 bis +18 | −2 bis +12 |


**Spiel 58849** (UHC Sparkasse Weißenfels – SC DHfK Leipzig, gleiche Halle und Übertragung wie 58868 und 58879, **nicht kalibriert**, gemessen 14.12.2026): 15 Torszenen, für jedes Tor eine. Die eingeblendete Uhr ist hier verlässlich (läuft 1:1, bleibt beim Tor stehen), etwa ±1 s. Abstand Tor – Szenenbeginn:

| Drittel | Tore (Abstand in s) | Median |
|---|---|---|
| 1. | 1:0 +19, 2:0 +23, 2:1 +22,5, 2:2 +23, 2:3 +24, 2:4 +24, 3:4 +23,5 | +23 |
| 2. | 4:4 +4, 5:4 +16, 6:4 +16, 6:5 −3 | +10 |
| 3. | 7:5 −2,5, 8:5 0, 9:5 −5,5, 10:5 −3,5 | −3 |

- **Dasselbe Muster wie in 58868 und 58879:** 1. Drittel rund +20, 3. Drittel rund 0 s. Das gilt also für diese Übertragung allgemein, nicht nur für einzelne Spiele.
- **Neu: Der Versatz springt auch innerhalb eines Drittels.** Im 2. Drittel liegen 4:4 (8:12) und 5:4 (9:04) 52 s Spielzeit auseinander, aber 12 s im Abstand; zum 6:5 fällt er wieder um 19 s. Innerhalb des 1. und 3. Drittels bleibt er auf ±3 s.
- FloorTag schlägt ohne Kalibrierung +11 s vor: im 1. Drittel 8–13 s zu früh, im 3. Drittel 11–16,5 s zu spät. Mit dem jeweils ersten Tor je Drittel gesetzt: 1. Drittel 3,5–5 s zu früh, 3. Drittel höchstens 3 s daneben, im 2. Drittel 12 s zu früh (5:4, 6:4) bzw. 7 s zu spät (6:5). Setzt man im 2. Drittel 4:4 und 5:4 (12 s auseinander, unter `SPREAD_MAX`), liegt der Median dazwischen: 6:4 dann 6 s zu früh, 6:5 13 s zu spät.
- Spät angetippte Tore gab es hier keine.

**Spiel 58962** (ESV Ingolstadt, andere Halle, 2. FBL Süd/Ost): **Szenen passen nicht zum Video.** Das Video ist 2:05 h lang, die Szenen reichen bis 2:54 h (10 446 s). Im Video steht bei 42:30 schon 1:0 im 1. Drittel, bei 55:00 laut Hallenuhr das 2. Drittel bei etwa 7:00 und 1:4, bei 1:25:39 das Spielende 5:5. Laut Szenen liegen zwischen dem 1:0 und dem 1:4 aber 43 Minuten, im Video höchstens 15. Der Versatz wächst also stückweise von rund −28 auf unter −88 Minuten: Dem Video fehlen Teile (vermutlich Abbrüche des Streams, die YouTube nicht aufgezeichnet hat), die Szenen rechnen dagegen mit der Uhrzeit seit Streamstart. Auch die Kapitel des Verbands im Video sind dadurch falsch („Streamstart“ reicht bis über 55:00 hinaus). Einzelne Tore sind deshalb nicht gemessen; ein Versatz je Drittel hilft hier nicht. FloorTag erkennt solche Fälle seit 12.12.2026 (Szenen hinter dem Videoende oder gesetzte Tore eines Drittels mehr als 30 s uneins) und bietet dann nichts zum Setzen an, sondern erklärt, warum.

**Spiel 58845** (Berlin Rockets, **kalibriert**): Hier lässt sich nur grob messen. Die eingeblendete Uhr ist nicht die offizielle Spieluhr (sie lief nach dem 1:0 bei 0:48 bis 0:53 weiter), die Hallenuhr ist nicht im Bild, und nach Toren schneidet die Regie Wiederholungen und einen Einspieler ein. Am Bild geschätzt (±2 s): 1:0 bei Szenenbeginn +13 bis +15 s, 2:0 bei +8 bis +10 s, 3:1 bei +3 bis +5 s; FloorTag schlägt kalibriert +8 s vor (Antippen bei +12 s minus `TAP_LAG` 4 s). Im Mittel passt `TAP_LAG` also, die einzelnen Tore streuen aber auch kalibriert um etwa ±5 s, weil das Sekretariat unterschiedlich schnell antippt. Im 2. Drittel (4:5) war das Tor bei dieser Auflösung nicht zu erkennen.

- Der alte Standard (`STREAM_LAG` 20 s, also Tor = Szenenbeginn + 31 s) lag 10–33 s zu spät.
- In beiden Spielen dasselbe Muster: 1. Drittel rund +20, 2. Drittel rund +8, 3. Drittel rund 0 s nach Szenenbeginn. Median aller 22 Tore +9,4 s, also etwa Antippen − 6 s. `STREAM_LAG` steht deshalb auf 0 (Tor = Antippen − `TAP_LAG`); ein fester Wert kann die Drift über das Spiel nicht abbilden.
- Innerhalb eines Drittels streut der Abstand um etwa ±3 s, **zwischen den Dritteln springt er um rund 10 s** (vermutlich verbindet sich der Stream in der Pause neu und baut Rückstand ab). Das Antippen selbst schwankt also wenig, der Versatz Halle–Bild ändert sich.
- Folgen (umgesetzt 12.12.2026): Versatz je Abschnitt aus den gesetzten Toren im selben Abschnitt (`goalSuggestions` in `highlights.js`), `STREAM_LAG` 0 s (nach beiden Messungen), Hinweis „ein Tor pro Drittel selbst setzen“. Probe in 58868 mit je einem gesetzten Tor pro Drittel (1:0, 6:1, 10:6): im 2. und 3. Drittel höchstens 3 s daneben, im 1. Drittel 1–8 s zu früh, weil ausgerechnet das 1:0 ungewöhnlich früh angetippt wurde (+13 statt meist +19). Mit zwei gesetzten Toren pro Drittel glättet der Median solche Ausreißer; wer genau sein will, setzt im 1. Drittel ein zweites. In 58879 streuen die Tore innerhalb eines Drittels stärker (2. Dr. 11 s, 3. Dr. 9 s); dort bleiben die Vorschläge nach einem gesetzten Tor pro Drittel bis 12 s daneben. Die Vorschläge sparen also das Suchen, „Ansehen“ und Nachjustieren bleiben nötig.

**Spiel 58874** (DJK Holzbüttgen, **kalibriert**, andere Halle und Übertragung, gemessen 13.12.2026): Die eingeblendete Uhr springt in Schüben (z. B. 7:27 → 7:39 in 2 s, steht dann 15 s), stoppt aber meist bei der Torzeit; die Werte unten sind aus der Uhr kurz vor dem Tor hochgerechnet und am Bild (Torjubel) geprüft, also etwa ±3 s. Abstand Tor – Szenenbeginn:

| Drittel | Tore (Abstand in s) | Median |
|---|---|---|
| 1. | 2:0 +13, 3:0 +4, 4:0 +12, 5:1 +11 (1:0 +34, Ausreißer) | +11,5 |
| 2. | 6:1 +10, 6:2 +10 (7:2 nicht lesbar, Uhr stand) | +10 |
| 3. | 8:2 +12, 9:3 +12, 10:3 +12, 10:4 +13, 11:5 +7 (9:2, 11:4 unsicher) | +12 |

- **Kein Sprung zwischen den Dritteln**, anders als in Weißenfels. Das Drittelmuster liegt also an der Übertragung dort, nicht am Verfahren.
- FloorTag schlägt kalibriert +8 s vor; die Tore liegen im Mittel 3–4 s später. Das Antippen kommt hier also kaum nach dem Tor (rund 0,5 s statt `TAP_LAG` 4 s); in 58845 passte 4 s im Mittel. Ein gesetztes Tor je Drittel gleicht das aus.
- Das 1:0 liegt 34 s nach Szenenbeginn, das Spiel lief bis dahin sichtbar weiter (Wiederholung ab 1230 s). Vermutlich zu früh angetippt; ein Ausreißer dieser Größe würde in FloorTag den Widerspruch (`SPREAD_MAX` 30 s) knapp auslösen, wenn man genau dieses und ein anderes Tor des Drittels setzt.

**Spiel 58772** (Floorball BB United – MFBC Leipzig, Damen, **nicht kalibriert**, andere Halle und Übertragung, gemessen 14.12.2026): 11 Torszenen, für das 5:7 gibt es keine. Gemessen an der Stelle, an der die eingeblendete Uhr stehen bleibt, und am Bild (Jubel, Anspiel in der Mitte) geprüft, etwa ±2 s. Die Einblendung ist hier nur bedingt verlässlich: Die Uhr springt in Schüben, schießt manchmal über und wird zurückgestellt (3:4: 17:57 → 18:00 → 17:59), weicht bis 4 s von der Saisonmanager-Zeit ab (2:4: steht bei 16:24, im Saisonmanager 16:20), und der Spielstand erscheint erst rund 30 s nach dem Tor. Abstand Tor – Szenenbeginn:

| Drittel | Tore (Abstand in s) | Median |
|---|---|---|
| 1. | 1:1 +22 (0:1 −7, spät angetippt) | – |
| 2. | 2:2 +16, 2:3 +21, 2:4 +26, 3:5 +12 (1:2 −25, 3:4 −34, spät angetippt) | +18,5 |
| 3. | 3:6 +21, 4:6 +19, 4:7 +21 | +21 |

- **Kein Sprung zwischen den Dritteln**, wie in 58874. Ohne die drei Ausreißer liegen alle Tore bei +12 bis +26 s, im Mittel rund +20 s. FloorTag schlägt ohne Kalibrierung +11 s vor (Antippen bei +15 s minus `TAP_LAG` 4 s), also im Mittel etwa 9 s zu früh; ein gesetztes Tor je Drittel gleicht das aus (im 3. Drittel danach höchstens 2 s daneben).
- **Drei von elf Toren liegen vor dem Szenenbeginn** (−7, −25, −34 s): Dort wurde 27 bis 54 s später angetippt als sonst. Die Szene zeigt dann nur noch Jubel bzw. das Anspiel danach, und „Ansehen“ (5 s vor dem Vorschlag) zeigt das Tor nicht. Setzt man ein solches Tor und ein normales im selben Drittel, liegen sie mehr als `SPREAD_MAX` (30 s) auseinander: FloorTag meldet den Widerspruch und bietet „Alle Tore setzen“ nicht mehr an. Das ist hier richtig, weil ein Versatz je Drittel die Ausreißer nicht trifft. Wer stattdessen nur das Ausreißer-Tor setzt, verschiebt alle Vorschläge des Drittels um 30 bis 60 s in die falsche Richtung.
- Folgerung: Ausreißer nach hinten (spät angetippt) sind häufiger und größer als angenommen; in 58874 gab es einen nach vorn (+34 s). Denkbar wäre, das Tor im Zweifel vor der Szene zu suchen („Ansehen“ mit längerem Vorlauf, wenn die Szene nur Jubel zeigt); das ist nicht umgesetzt.

**Spiel 58763** (Floorball BB United – Dümptener Füchse, Damen, gleiche Halle und Übertragung wie 58772, aber **kalibriert**, gemessen 14.12.2026): 11 Torszenen, für das 1:4 gibt es keine. Die Regie spielt nach fast jedem Tor sofort eine Wiederholung von rund 13–15 s ein, **samt eingeblendeter Uhr und Spielstand**: Die Uhr läuft bis zur Torzeit, springt dann zurück (0:2: 16:39 → 16:28) und erreicht die Torzeit ein zweites Mal. Gemessen ist das erste Erreichen (live), geprüft daran, dass die Uhr davor ohne Sprung läuft, etwa ±2 s. Die Uhr weicht bis 2 s von der Saisonmanager-Zeit ab (2:8: steht bei 10:42, im Saisonmanager 10:44) und schießt einmal über (1:5: 20:00 statt 19:59). Abstand Tor – Szenenbeginn:

| Drittel | Tore (Abstand in s) | Median |
|---|---|---|
| 1. | 0:1 +10, 0:2 +14, 1:3 +12,5, 1:5 +10,5 (1:2 −14, spät angetippt) | +11,5 |
| 2. | 2:5 +10,5, 2:6 +13 (2:7 −16,5, spät angetippt) | +11,5 |
| 3. | 2:8 +10, 2:9 +11,5, 2:10 +11,5 | +11,5 |

- **Die Kalibrierung fängt den Versatz ab:** Ohne Ausreißer liegen alle Tore bei +10 bis +14 s (58772 ohne Kalibrierung: +12 bis +26). FloorTag schlägt kalibriert +8 s vor, also 2–6 s zu früh, wie in 58874. Mit einem gesetzten Tor je Drittel (dem ersten normalen) liegen die übrigen normalen Tore höchstens 4 s daneben.
- **Kein Sprung zwischen den Dritteln**, wie in 58772 und 58874.
- **Spät angetippt wird auch hier:** 2 von 11 Toren liegen 14 bzw. 16,5 s vor dem Szenenbeginn, also rund 25 s später angetippt als sonst. In beiden Fällen beginnt die Szene erst nach der Wiederholung. Vermutlich wartet das Sekretariat manchmal die Wiederholung ab; das würde auch die Ausreißer in 58772 erklären (gleiche Übertragung). Nach einem gesetzten normalen Tor liegt der Vorschlag für diese Tore 24 bzw. 27 s zu spät.
- `SPREAD_MAX` greift hier nicht sicher: Im 2. Drittel liegen das Ausreißer-Tor und das 2:6 29,5 s auseinander, also knapp unter 30 s. Setzt man beide, meldet FloorTag keinen Widerspruch, und der Vorschlag für das übrige Tor des Drittels (2:5) liegt rund 12 s zu früh.
- Für die Messung wichtig: In Übertragungen mit Wiederholung ist die eingeblendete Uhr nur bis zum ersten Erreichen der Torzeit brauchbar; danach zeigt sie die Wiederholung.
**Spiel 58856** (Berlin Rockets – Floor Fighters Chemnitz, **kalibriert**, gleiche Halle wie 58845, versucht 14.12.2026): **nicht messbar.** Die Übertragung blendet keine Spieluhr ein, die Hallenuhr ist nicht im Bild, und die Kamera schwenkt von Hand. Am Bild allein war das 0:1 (Szenenbeginn 3256 s) im Bereich 3226–3282 s nicht sicher zu erkennen. Die Kapitel des Verbands im Video (z. B. „0:1 …“ bei 54:21) stammen vermutlich aus denselben Szenen und taugen deshalb nicht zum Gegenprüfen.

**Folge (umgesetzt 14.12.2026):** `TAP_LAG` gilt jetzt getrennt: kalibriert 1 s (Tor = Szenenbeginn + 11 s), ohne Kalibrierung weiter 4 s. Grundlage sind 58874 und 58763 (Median je +11,5 s) und 58845 (grob +9 s). In 58763 liegen damit alle normalen Tore ohne eigenes gesetztes Tor höchstens 3 s daneben (vorher 2–6 s zu früh), in 58845 im Mittel etwa 2 s zu spät (einzelne Tore dort bis 7 s). Ohne Kalibrierung streut der Versatz Halle–Bild zwischen den Spielen zu stark (58772 rund +20 s, Weißenfels mit Sprüngen), dort hilft ein anderer fester Wert nicht.

**Versatz aus dem nächsten gesetzten Tor statt Median des Drittels? Geprüft 14.12.2026, verworfen.** Mit den gemessenen Toren aus 58763, 58849, 58868 und 58879 nachgerechnet (mittlerer / größter Fehler der übrigen Tore in s):

| Gesetzt | Median des Drittels (bisher) | nächstes gesetztes Tor | zwischen den Nachbarn interpoliert |
|---|---|---|---|
| erstes je Drittel | 5,0 / 27 | 5,0 / 27 | 5,0 / 27 |
| jedes zweite | **3,7 / 16** | 6,4 / 30 | 6,5 / 26 |
| erstes und letztes je Drittel | **5,0 / 24** | 5,6 / 30 | 5,3 / 26 |

Der Median ist robuster: Ein spät angetipptes oder ungewöhnliches Tor zieht beim nächsten Nachbarn die Vorschläge in seiner Umgebung voll mit, im Median fällt es heraus. Sprünge mitten im Drittel wie in 58849 sind seltener als solche Ausreißer. `goalSuggestions` bleibt beim Median je Drittel.

- Für die Live-Erfassung heißt das: Ein Anker je Drittel ist nicht nur bequem, sondern nötig (siehe „Entscheidungen“).

## Erste Version (MVP)

Reihenfolge: zuerst die gemeinsame Oberfläche als Relive im Video (siehe oben), dann die Live-Seite mit Uhrzeit. Beides nur für freigeschaltete Accounts.

### Seite `live.html` (Schritt 2, gebaut 14.12.2026)

Umgesetzt in `web/live.html` und `web/js/live.js` (Styles `.live-*` in `app.css`), noch nicht verlinkt und ohne Freischaltung:

- `live.html?spiel=58668` bzw. Eingabe der Spiel-ID, darunter die Spiele mit Live-Datei in diesem Browser. Gespeichert werden nur Teamnamen, Datum und Liga (`floortag-livegame:<Spiel>`), keine Spieler. Ohne Netz öffnet sich ein schon einmal geladenes Spiel aus diesem Speicher.
- Je Team eine Hälfte in Teamfarbe: Schuss aufs Tor, daneben, geblockt, Tor; Bully gewonnen; Ballgewinn; Torhüter raus (umschaltbar auf „Torhüter wieder drin“). Darüber Zustand („1. Drittel läuft“, Zeit seit Anpfiff) und ein Knopf für Anpfiff bzw. Ende des Abschnitts (bis Penaltyschießen). Das Drittelende beendet offene Phasen „Torhüter raus“.
- Der Hinweis über den Knöpfen steht immer da (Text je Zustand). Verschwand er beim Anpfiff, rutschten die Knöpfe nach oben, und der erste Tipp traf den falschen Knopf.
- „Rückgängig“ nimmt jede Änderung zurück, auch Anpfiff und Drittelende (Verlauf der letzten 30 Stände, nur in der Sitzung). Kurze Meldung und Vibration nach jedem Tipp. „Liste“ zeigt alles mit Uhrzeit, neueste zuerst, mit Entfernen, „Live-Datei sichern“ (JSON) und „Anderes Spiel“. Zählung je Team für den laufenden Abschnitt.
- Jeder Tipp wird sofort gespeichert (`floortag-live:<Spiel>`), Gerätekennung unter `floortag-live-device`. Bildschirm bleibt an (Screen Wake Lock, nach Rückkehr in den Tab neu angefordert). Ändert ein anderer Tab die Live-Datei, übernimmt die Seite sie.
- Getestet im eingebauten Browser in Handygröße (hell und dunkel): Tippen, Phase an und aus, Rückgängig, Drittelende, Liste, Neuladen, Spiel ohne Netz, Umrechnen der gespeicherten Datei mit `liveToTags`. Auf echtem Handy noch nicht.

Ursprünglicher Plan:

- Spiel vorher wählen (Spielplan bzw. Spiel-ID). Teams und Ergebnisstruktur werden geladen und lokal gehalten, damit die Seite in der Halle ohne Netz weiterläuft.
- Fürs Handy gebaut: große Knöpfe, eine Hälfte pro Team, fest nach Teamfarbe (nicht nach Spielfeldseite, sonst kippt es beim Seitenwechsel), hoher Kontrast.
- Ablauf der Abschnitte: „Anpfiff“, „Drittelende“, Verlängerung, Penaltyschießen. Der Anpfiff ist der Anker für den Abgleich.
- Knöpfe (Teilmenge des Katalogs in `tags.js`, gleiche Schlüssel):
  - Torschuss mit Ergebnis: aufs Tor (gehalten), daneben, geblockt, Tor (`shot` mit `on`/`off`/`blocked`/`goal`)
  - Bully mit Gewinner (`faceoff`)
  - Ballgewinn (`turnover`)
  - Torhüter raus (Phase, `empty_net`)
  - Strafe, Auszeit (nur als Anker für die Saisonmanager-Ereignisse, siehe unten)
  - **„Szene merken“**: neutrale Marke für „später ansehen“, ohne Code-Bedeutung. Bisher nicht im Katalog, neuer Schlüssel nötig (Vorschlag `mark`).
- „Rückgängig“ für den letzten Tag, Liste zum Korrigieren in der Drittelpause.
- Jeder Tag wird sofort gespeichert (`floortag-live:<Spiel>`), Absturz oder Neuladen dürfen nichts kosten.
- Bildschirm bleibt an (Screen Wake Lock API).

### Datenmodell und Abgleich (Schritt 1, gebaut 14.12.2026)

Umgesetzt in `web/js/livesync.js` (ohne DOM, Tests `tests/livesync.test.js`), noch ohne Oberfläche:

- **Erfassen:** `newLive`, `startPeriod` (Anpfiff, beendet einen laufenden Abschnitt; ein zweiter Anpfiff desselben Abschnitts korrigiert ihn), `endPeriod`, `addLiveTag` (nur `LIVE_KEYS`: Schuss mit Ergebnis, Bully mit Gewinner, Ballgewinn, Torhüter raus als Phase), `endLivePhase`, `undoLast`, `removeLiveTag`. Jede Funktion gibt eine neue Live-Datei zurück. Tag-IDs `l1`, `l2` … laufen über `seq` weiter, auch nach „Rückgängig“.
- **Prüfen:** `cleanLive` lässt nur bekannte Felder durch (für Speicher, Datei und Account).
- **Abgleich:** `liveToTags` rechnet je Abschnitt Videozeit = Uhrzeit − Anpfiff + Drittelbeginn (aus dem Sync oder von Hand, `starts`) + Feinversatz. Tags in Pausen, ohne Drittelbeginn, vor oder hinter dem Video bzw. außerhalb der Drittelgrenzen im Sync werden gemeldet (`skipped`), nicht verschoben. Warnungen: Drittel live und im Video mehr als 5 s verschieden lang (Hinweis auf Schnitt oder Streamlücke), freie Anker im Abschnitt. Torhüter raus, die erst in der Pause beendet wird, gilt bis zur Drittelgrenze.
- **Übernehmen:** `applyLiveTags` ist wiederholbar. Tags tragen die ID `L<Gerät>-<Live-ID>`; schon übernommene werden in Zeit und Ende nachgezogen, Nachgetragenes (Spieler, Ort, Kommentar) bleibt. Neue laufen über `mergeTagLayer`, ein eigener Tag mit gleichem Code und Team höchstens 1 s daneben gilt als derselbe.
- Abweichend vom Entwurf: `seq` als Zähler für die IDs; Strafe, Auszeit und „Szene merken“ sind noch nicht dabei.

Ursprünglicher Entwurf:

```js
{
  v: 1, game: 58668,
  device: 'a1b2c3',            // zufällige Kennung des Geräts, für spätere Mehrfacherfassung
  role: 'all',                 // Erfassungsbereich, in der ersten Version immer „all“
  clockOffset: 0,              // Abweichung Gerät ↔ Serverzeit in ms (später, siehe unten)
  periods: [{ period: 1, start: 1765468800000, end: 1765470900000 }],
  tags: [{ id: 'l1', key: 'shot', team: 'home', outcome: 'blocked', at: 1765468912345 }]
}
```

### Abgleich in der Spielansicht (Schritt 3, gebaut 14.12.2026)

Umgesetzt als Bereich „Live-Erfassung übernehmen“ (`web/js/livepanel.js`, eingehängt in `main.js`, Abschnitt `#liveImport` in `index.html`), nur im Modus Analyse und nur, wenn es in diesem Browser eine Live-Datei zum Spiel gibt (`floortag-live:<Spiel>`). Eine Freischaltung gibt es noch nicht, siehe Schritt 4.

- Je Abschnitt: Zahl der Tags und der Anpfiff im Video aus dem Sync. Fehlt er, setzt „Jetzt setzen“ den Drittelbeginn im Sync an der aktuellen Videostelle (wie die Drittelleiste, also gleich gespeichert und Teil des Syncs). Dazu ein Vorschlag aus dem nächstgelegenen Abschnitt mit Anpfiff (`suggestStarts`: Die Live-Datei kennt den echten Abstand der Anpfiffe; passt nur, wenn das Video dazwischen durchläuft) mit „Vorschlag ansehen“ (5 s vorher).
- Warnungen je Abschnitt (Drittel im Video kürzer bzw. länger als live, freie Anker) und eine Zeile, was nicht übernommen wird (Pausen, vor bzw. hinter dem Video, außerhalb der Drittelgrenzen).
- Vorschau der ersten drei Tags mit Sprung (3 s vorher) und Feinversatz ±1 s für alle.
- „n Tags übernehmen“ über `applyLiveTags`, Meldung mit „Rückgängig“; danach „erneut übernehmen“ (zieht Zeit und Ende nach, Nachgetragenes bleibt). Der Feinversatz wird nicht gespeichert, sondern beim Öffnen aus den schon übernommenen Tags abgelesen (`appliedFine`, Median); sonst hätte „erneut übernehmen“ nach dem Neuladen alles unbemerkt zurückgeschoben.
- „Andere Live-Datei laden“: gesicherte Live-Datei aus `live.html`, nur zum selben Spiel; gilt nur bis zum Neuladen. Ohne Live-Datei in diesem Browser ist der Bereich bisher gar nicht zu sehen; mit der Freischaltung (Schritt 4) wird er für Beta-Accounts immer sichtbar.
- Getestet im eingebauten Browser mit Spiel 58668 und einer erfundenen Live-Datei (drei Drittel, neun Tags): Anpfiff setzen, Vorschlag ansehen und übernehmen, Feinversatz, Übernehmen, Neuladen (Feinversatz wiedererkannt), erneut übernehmen mit nachgetragenem Spieler, Rückgängig, Datei zu fremdem Spiel bzw. keine Live-Datei.
- Die Anleitung (`help.js`) erwähnt den Bereich noch nicht; das kommt mit der Freischaltung.

Ursprünglicher Plan:

- „Live-Erfassung übernehmen“: Versatz pro Drittel.
  - Ist der Drittelbeginn im Sync gesetzt, ergibt sich der Versatz ohne Klick (Anpfiff in Uhrzeit ↔ Drittelbeginn in Videozeit).
  - Sonst „Jetzt setzen“ am Anpfiff im Video.
- Vorschau „Erste drei Tags prüfen“, globaler Feinversatz ±1 s.
- Übernahme in die Tag-Ebene über `mergeTagLayer` (wiederholbar ohne Dubletten). Live-Tags tragen eine eigene ID-Reihe, damit ein zweiter Abgleich sie wiedererkennt.
- Live-Tags in einer Lücke des Videos (vor dem ersten bzw. nach dem letzten Bild, zwischen freien Ankern) werden gemeldet statt still verschoben.
- Logik ohne DOM in einem eigenen Modul (Vorschlag `js/livesync.js`) mit Tests.

## Danach

### Sync aus der Live-Erfassung

- Live-Tore, Strafen und Auszeiten werden nach Reihenfolge, Team und Stand den Ereignissen aus dem Saisonmanager zugeordnet. Anpfiff und Drittelende ergeben die Drittelgrenzen.
- Das ergibt **Vorschläge** für die Sync-Ebene, nie automatisch übernommen („Vorschläge übernehmen“, einzeln abwählbar).
- Live-Tore werden keine eigenen Tags „Tor“, sie sind Anker für die Saisonmanager-Tore. Ein live getipptes `shot`/`goal` bleibt nur, wenn es zusätzlich eine Position bekommt (Schuss-Modul).
- Uneindeutige Zuordnung (Tor vergessen, doppelt getippt) zeigt die Ansicht als offen an.

### Live-Statistik für die Drittelpause

- Schüsse je Ergebnis, Bully-Quote, Ballgewinne pro Drittel und Team, direkt auf der Live-Seite (Grundlage `stats.js`).
- Nutzen auch ganz ohne Video: Spiele ohne Stream, Scouting des Gegners von der Tribüne.

### Mehrere Erfasser

- Jedes Gerät wählt einen **Bereich** (`role`). Am sinnvollsten ist die **Aufteilung nach Team**: Erfasser A tippt alles, was Team A tut (Schüsse, Bullys, Ballgewinne), Erfasser B das Gleiche für Team B. Das passt zum Grundsatz „aus Sicht des handelnden Teams“ und erzeugt keine Dubletten.
- Nicht nach „Schüsse“ und „Saves“ trennen: Ein Save ist derselbe Schuss aus der Gegenperspektive, das würde doppelt zählen bzw. widersprüchliche Ergebnisse erzeugen. Geht nur, wenn einer die Schüsse tippt und der andere nur etwas anderes (z. B. Bullys oder Blöcke auf dem Feld).
- Uhren der Geräte weichen um Sekunden ab: entweder tippt jedes Gerät den Anpfiff selbst (eigener Anker), oder die Seite misst beim Start den Versatz zur Serverzeit (`Date`-Kopf einer API-Antwort, `clockOffset`).
- Zusammenführen über die vorhandene Logik (`mergeTagLayer`), Weg zwischen Geräten über den Account oder eine Datei.

### Block auf dem Feld (noch unentschieden)

- Idee: Vor dem Spiel die Blöcke des eigenen Teams anlegen (Block 1–3, Überzahl, Unterzahl, je mit Spielern). Live ein Umschalter „Auf dem Feld: B1 B2 B3 ÜZ UZ“ als Zustand mit Uhrzeit.
- Gewinn: Aufstellungen bei Toren ergeben sich nach dem Abgleich automatisch (`lineups.js`), damit Plus/Minus, dazu Schüsse und Bullys je Block, Eiszeit je Block.
- Aufwand: Wechsel alle 45–90 s, das ist eine eigene Aufgabe für eine Person und kaum nebenbei zu schaffen. Fliegende Einzelwechsel bildet ein Block nur ungefähr ab (Aufstellungen bleiben im Nachtrag korrigierbar).
- Vorschlag: nicht in der ersten Version, aber im Datenmodell als Phase vorsehen und als eigener Bereich (`role: 'lines'`) für eine zweite Person.

### Offline und Geräte

- **Service Worker (gebaut 14.12.2026, Schritt 4c):** `web/live-sw.js`, angemeldet aus `js/live.js` mit `scope: './live.html'`, gilt also nur für die Live-Seite; alle anderen Seiten bleiben ohne. Beim Installieren speichert er die Dateien aus `FILES` (Seite, acht Module, CSS, Schriften, Manifest, Symbol; Cache `floortag-live-v1`). Netz zuerst: Mit Netz kommt immer der neueste Stand und wird nebenbei gespeichert (nach einem Deploy also sofort ohne Versionswechsel), ohne Netz bzw. nach 4 s ohne Antwort die gespeicherte Fassung (Schlüssel ohne Suche, `live.html?spiel=…` → `live.html`). `api/` geht nie in den Speicher. `tests/livesw.test.js` prüft, dass `FILES` alles enthält, was `live.html` lädt (Module samt Importen, CSS, Schriften aus `fonts.css`); ändert sich das, `FILES` anpassen. Den Cache-Namen nur erhöhen, wenn alte Fassungen sicher weg sollen.
- Getestet im eingebauten Browser auf `localhost:8002`: Seite mit Netz geladen (26 Dateien gespeichert), Server gestoppt, neu geladen: Seite mit Schriften, Teamnamen und Freischaltung startet, Tippen geht, „kein Netz“ wird gemeldet; Server wieder an: Hochladen nachgeholt. Die Spielansicht wird nicht gesteuert. Auf echtem iPhone (Safari und Home-Bildschirm-App) noch nicht getestet; bei langsamem statt fehlendem Netz kann der Start durch die 4 s je Datei dauern.
- **Anleitung (14.12.2026):** `live.html` hat unten „So geht’s“ als `<details>` ohne Skript (auch ohne Netz da): vor dem Spiel, Anpfiff und Ende, Mittippen, Vertippt, Speichern, nach dem Spiel. In der Anleitung der Spielansicht (Modus Analyse, `help.js`) steht der Schritt „Live-Erfassung übernehmen“ mit `feature: 'live'`, also nur für Freigeschaltete.
- **iOS:** Die Home-Bildschirm-App hat einen eigenen `localStorage`, getrennt von Safari. Wer in der App tippt und in Safari abgleicht, findet nichts. Lösung: Abgleich über den Account (wie Stände und Sterne), ohne Account Export und Import der Live-Datei.
- **Abgleich über den Account (gebaut 14.12.2026, Schritt 4b):** Migration 14 mit Tabelle `live_captures` (Account, Spiel, Gerät, Live-Datei als JSON, Zahl der Tags, Datum), Logik in `web/api/lib/live.php`, Schnittstelle `web/api/live.php` (GET Übersicht bzw. `?spiel=`, POST `put`/`delete`; nur angemeldet und freigeschaltet, das prüft der Server selbst; 60 Schreibvorgänge pro Minute, höchstens 300 Erfassungen je Account, 400 kB). Jedes Gerät schreibt nur seine eigene Zeile (Kennung `device`), deshalb ohne Revision und ohne Zusammenführen. `ft_live_clean` prüft dasselbe wie `cleanLive`; beide Tests vergleichen mit `fixtures/live-clean.json` (der Server lehnt eine ungültige Gerätekennung ab, der Browser setzt dann `x`). Fällt mit dem Account weg; nach dem Zurücknehmen der Freischaltung bleiben die Daten, sind aber nicht erreichbar.
- `live.html` lädt nach jeder Änderung mit 2 s Pause hoch (`js/livestore.js`, `pushLive`), beim Öffnen, bei `online` und beim Verlassen der Seite (`keepalive`). Welcher Stand am Account liegt, merkt `floortag-live-sent:<Spiel>` als Prüfsumme (`liveHash`). Eine Zeile unter den Knöpfen sagt „Am Account gesichert um …“ bzw. „Noch nicht am Account: kein Netz …“.
- Der Bereich in der Spielansicht holt alle Erfassungen des Spiels vom Account (`fetchLive`) und legt sie mit der aus diesem Browser zusammen (`combineCaptures`: für das Gerät dieses Browsers gilt die Fassung im Browser, dann nach Zahl der Tags). Bei mehreren wählt man eine aus; „Andere Live-Datei laden“ bleibt für den Weg ohne Account.
- Getestet im eingebauten Browser mit einem freigeschalteten Account: Hochladen, ohne Netz und nachgeholt, zweite Erfassung als anderes Gerät, Auswahl, Laptop ohne eigene Erfassung bekommt beide vom Account.

### Später denkbar

- YouTube-Livestreams: Die Data API liefert die echte Startzeit (`actualStartTime`). Daraus ein Startwert für den Versatz ohne jeden Anker, genau nur auf etwa ±10 s (Vorlauf, DVR-Schnitt), also nur als Vorschlag. Braucht einen YouTube-Key auf dem Server.
- Kalibrierung der Reaktionszeit aus den Toren, deren Stelle im Sync von Hand gesetzt ist.

## Hinweise

- **Reaktionszeit:** Wer tippt, ist 1–3 s zu spät. Wird der Anker (Anpfiff) ebenfalls live getippt, ist er gleich spät, der Fehler hebt sich weitgehend auf. Der Vorlauf der Clips (Standard 8 s) deckt den Rest ab.
- **Geschnittene Videos:** Fehlen im VOD Pausen, ist der Anker pro Drittel Pflicht; fehlt ein Stück mitten im Drittel, braucht es freie Anker bzw. „nicht im Video“ wie bisher.
- **Wer tippt?** Realistisch nicht der Trainer an der Bande, sondern jemand von der Bank oder Tribüne. Deshalb keine Pflichtfelder, so wenig Knöpfe wie möglich.
- **Datenschutz:** Die erste Version enthält keine Personen. Mit Blöcken werden es Leistungsdaten mit Personenbezug, dann gelten die Regeln der Tag-Ebene (privat, Team, Jugendschutz). Keine neuen Datenflüsse, gespeichert wird lokal bzw. am Account.

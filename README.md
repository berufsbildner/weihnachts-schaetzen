# Weihnachts-Schätzen · Strichfiguren-Version

Alternative Optik im Stil Nr. 18 «Stick-figure Explainer» aus [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar): warmes Papier, Strichmenschen in einer einzigen Linienstärke, eine einzige Akzentfarbe (Rot), linksbündige Jost-Schrift. Spiellogik, Netz und Fragen sind identisch mit der Originalversion.

Multiplayer-Schätzspiel für den Teamabend von berufsbildner.ch. Statische Web-App ohne Backend und ohne Konten:

- `host.html` läuft auf dem Laptop am Beamer (Moderation, Strichfiguren-Bühne).
- `index.html` ist die Handy-Ansicht der Mitspielenden (nur Name eingeben).

Die Handys verbinden sich per WebRTC (PeerJS) direkt mit dem Host-Browser. Der öffentliche PeerJS-Broker `0.peerjs.com` vermittelt nur den Verbindungsaufbau. Der Host-Browser hält als einzige Instanz den vollen Spielstand und speichert ihn laufend in `localStorage`.

## Bedienung am Abend (7 Schritte)

1. **Laptop vorbereiten:** Laptop an Beamer und Ton anschliessen, `host.html` öffnen (z. B. `https://<user>.github.io/<repo>/host.html`). Warten, bis die Bühne erscheint und unten **online** steht. Einmal in die Seite klicken (schaltet den Ton frei), dann **Vollbild** (oder Taste `F`).
2. **Anmelden lassen:** Alle scannen den grossen QR-Code und geben ihren Namen ein. Mit jeder Anmeldung läuft eine Strichfigur mit dem Namen auf die Bühne. Personen ohne Handy erfasst du unter **Einstellungen → Gast hinzufügen**.
3. **Runde starten:** **Spiel starten** (Leertaste, Enter, Pfeil rechts oder Presenter). Alle ohne Geschenk schätzen auf dem Handy. Wer noch nicht geschätzt hat, steht grau und nachdenklich da; wer geschätzt hat, wird schwarz und hebt die Hand. Gäste-Schätzungen tippst du in den Einstellungen neben den Namen.
4. **Schliessen und auflösen:** **Eingabe schliessen**, dann **Auflösung starten**. Die Figuren springen an ihre Stelle auf dem Zahlenstrahl, ein roter Pfeil läuft zur Lösung, Rot fliesst zur nächsten Schätzung, die Gewinnerin oder der Gewinner wird rot, jubelt und bekommt ein Geschenk (gut 6 Sekunden). Wer gewonnen hat, holt ein Geschenk vom Tisch.
5. **Umschlag:** Nach der Auflösung heisst der Hauptknopf **Umschlag wählen**. Die Gewinnerin oder der Gewinner holt sich am Geschenketisch einen der noch freien Umschläge (Nº 01 … Nº 17). Leertaste/Enter/Pfeil rechts öffnet die Auswahl «Umschlag für Anna»: denselben Umschlag anklicken oder die Nummer tippen (`7` oder `07`) und Enter. Vergebene Umschläge sind grau und tragen den Namen. Die Bühne zeigt dann das Piktogramm gross mit «Nº 07» und «Anna öffnet Nº 07», damit alle beim Vorlesen des Gutscheins mitschauen. Bei Gleichstand wird pro Person nacheinander gewählt (ein Klick pro Person). **Überspringen** (in der Auswahl, für eine Person) oder **Ohne Umschlag weiter** (Leiste, für alle) lässt den Schritt aus; **Abbrechen** oder Esc schliesst die Auswahl. Fehlgriffe nimmst du unter **Einstellungen → Umschläge → Zurücknehmen** zurück. Das Handy der Person zeigt den Umschlag ebenfalls.
6. **Weiter:** **Nächste Frage**, bis nur noch eine Person übrig ist. Dann **Letztes Geschenk vergeben**, auch hier **Umschlag wählen**, dann **Abschluss**. Danach fassen sich alle an den Händen, Rot läuft durch die ganze Reihe, und «Frohe Weihnachten» erscheint mit der Liste aller Gewinner samt Umschlagnummer und kleinem Piktogramm. Gewinner der früheren Runden stehen bis dahin mit ihrem Geschenk beim Baum.
7. **Wenn etwas hakt:** Neu laden ist sicher: Der Host macht nahtlos weiter, Handys verbinden sich automatisch neu. **Andere Frage** tauscht die Frage, **Wieder öffnen** öffnet die Eingabe nochmals. Unter **Einstellungen** kannst du Personen entfernen, Fragen bearbeiten oder (doppelt bestätigt) ein neues Spiel starten.

Später Ankommende scannen den kleinen QR-Code oben links und machen ab der nächsten Eingabe mit.

## Start und Entwicklung

```bash
npm install
npm run dev          # http://localhost:5174/host.html  und  http://localhost:5174/?r=CODE
```

URL-Parameter für `host.html`:

| Parameter | Wirkung |
|---|---|
| `?ps=host:port` | eigener PeerJS-Server statt `0.peerjs.com` (gilt auch für `index.html`; der QR-Code reicht ihn weiter) |
| `?still` | Standbild ohne Schrift: drei Figuren Hand in Hand neben dem Baum (für das Handy-Hintergrundbild) |

## Test

```bash
npm run build
npm test             # startet bei Bedarf `peerjs --port 9000` und `vite preview --port 4174`, spielt mit Playwright durch
```

Der Durchlauf (`tests/playtest.mjs`) nutzt einen Host-Tab (1920×1080) und 6 Handy-Tabs (390×844) über `?ps=localhost:9000` plus einen Gast. Er prüft Anmelden, Schätzen in Schweizer Formaten, Ändern einer Schätzung, Gleichstand, eine leere Runde, «Andere Frage», Host-Neuladen (während der Eingabe und während des Resultats), Handy-Neuladen, letztes Geschenk, Finale und dass jede Auflösung höchstens 8 Sekunden dauert. Er legt Screenshots aller Phasen in `screenshots/` ab.

- Unter macOS nimmt der Test das installierte **Google Chrome** (`channel: chrome`): Die macOS-Firewall blockiert eingehendes WebRTC für das unsignierte «Chromium for Testing» stumm. Mit `CHANNEL=chromium npm test` wird trotzdem das mitgelieferte Chromium verwendet.
- `npm run bg` erzeugt `public/bg.jpg` (Standbild für den unteren Rand der Handy-Ansicht) neu. Dafür muss `vite preview --port 4174` laufen.

## Deploy

Der Build ist ein statischer Ordner `dist/` mit relativen Pfaden (`base: './'`). Er läuft unter jedem Unterpfad.

**GitHub Pages (empfohlen, Workflow liegt bei):**

1. Repository auf GitHub anlegen und diesen Ordner pushen (Branch `main`).
2. Auf GitHub: *Settings → Pages → Build and deployment → Source: GitHub Actions*.
3. Der Workflow `.github/workflows/deploy.yml` baut und veröffentlicht bei jedem Push auf `main` (oder manuell über *Actions → Deploy to GitHub Pages → Run workflow*).
4. Moderation: `https://<user>.github.io/<repo>/host.html`, Spieler-Link: `https://<user>.github.io/<repo>/?r=CODE` (steht im QR-Code).

**Netlify Drop (ohne Konto-Setup im Repo):**

1. `npm run build`
2. <https://app.netlify.com/drop> öffnen und den Ordner `dist/` ins Fenster ziehen.
3. Netlify zeigt eine URL wie `https://xyz.netlify.app`. Moderation: `…/host.html`.

HTTPS ist für Kamera-QR-Scans und WebRTC auf Handys praktisch Pflicht. Beide Varianten liefern HTTPS.

## Technik

- **Netz:** PeerJS 1.5 (`peerjs` aus npm). Host-ID `bbx-xmas-<RAUMCODE>`, Code aus 4 Grossbuchstaben ohne I und O (keine Ziffern). PeerJS bringt Google-STUN (`stun:stun.l.google.com:19302`) und eigene TURN-Server (`turn:eu-0.turn.peerjs.com:3478`, `turn:us-0.turn.peerjs.com:3478`) mit (geprüft in `node_modules/peerjs/dist`).
- **Nachrichten:** Spieler → Host `hello {pid, name}`, `name {name}`, `guess {round, value}`. Host → Spieler `state {…}` (persönliche Sicht, nie die Zahlen anderer vor der Auflösung) und `ping` alle 3 s.
- **Identität:** zufällige Spieler-ID in `localStorage`. Handys versuchen nach einem Abbruch alle 2 s neu zu verbinden. Ohne Ping für 10 s gilt die Verbindung als tot. Eine noch nicht bestätigte Schätzung bleibt gespeichert und wird nachgeschickt.
- **Host-Neustart:** kompletter Spielstand in `localStorage` (`bbx-xmas-game`, Fragen in `bbx-xmas-questions`). Bei `unavailable-id` (der Broker hält die alte ID noch kurz) neuer Versuch alle 3 s, bis zu etwa 90 s.
- **Stil Nr. 18 (Stick-figure Explainer):** Papier #F5ECD6 (sehr helles Eigelb-Beige, wie Malerkrepp; im Original #F3F0EA) mit feinem warmem Korn (einmal gerechnet), Tinte #24242C, Grautöne #9C927C / #E7DABB; der QR-Code steht ohne weisse Karte auf dem Papierton (2 Module Ruhezone, im Playtest per BarcodeDetector dekodiert), Grundsätzlich eine Akzentfarbe: das Rot (#C8462F). Rot bedeutet auf jedem Bild genau eine Sache: im Wartebild den Raumcode, in der Auflösung die Lösung und wer ihr am nächsten ist, im Finale die verbundene Reihe. Für Weihnachten bewusst gelockert: Mützen, Schals und Geschenke sind rot bzw. farbig, Kugeln, Lichter und Geschenke tragen die Markenfarben (#0067AD, #63AF47, #388583). Gewinner werden deshalb nicht rot gefüllt, sondern golden (#F8AC00) markiert: dicker Goldschein hinter den Tintenlinien, ein goldener Stern über dem Kopf, Name und Wert mit goldenem Leuchtmarker hinterlegt (Tinte bleibt lesbar), und der Weg von der Lösung zum nächsten Wert läuft gold mit Tintenrand. Rot bleibt für die Lösung selbst (Pfeil und Zahl).
- **Figuren:** `src/engine/stick.js` (aus Lemo-Opuscar, MIT): Skelett mit Hüfte, gebogener Wirbelsäule, zweiteiligen Armen, IK-Beinen und Kopf, der nur um den Hals dreht. Jede Gliedmasse ist eine einzige quadratische Kurve mit dem Gelenk als Kontrollpunkt («even hose», ≈ 8 px bei 380 px Höhe, √-skaliert). Jeder Parameter hängt an einer gedämpften Feder (Oberarm schnell, Unterarm langsamer, Kopf am losesten); im Original offline vorberechnet, hier in Echtzeit mit festem Schritt 1/600 s. Atmen und Schwanken mit eigener Phase pro Person. Händehalten im Finale: beide Hände wandern zum Griffpunkt, danach werden die Kontrollpunkte auf eine Linie gedreht, sodass zwei Arme als ein Schlauch erscheinen; das Rot läuft Glied für Glied hindurch, dann heben alle die Hände als Welle.
- **Persönlichkeit pro Figur:** `src/host/persona.js` würfelt aus der Spieler-ID (fest, also auch nach einem Neuladen gleich): Grösse, Bein-, Arm- und Rumpflänge, Standbreite, Kopfgrösse und -form (oval schmal bis breit), Frisur (Stacheln, Locke, Dutt, Pony, Pferdeschwanz, lange Haare, Büschel), Kopfbedeckung (Zipfelmütze, Wollmütze, Zylinder, Geweih, Ohrenschützer, Schleife), Brille (rund, eckig, Sonnenbrille) und Schal. Auch die Bewegung ist eigen: Tempo, Stärke des Schwankens, Wippen, Armhaltung, leichte Neigung von Körper und Kopf, Schrittlänge beim Gehen, Sprunghöhe und Armstil beim Hüpfen (hoch, seitlich, angezogen), Jubelpose (V, weit, Faust, Winken) und mit welcher Hand jemand aufzeigt. Alles in der Strichfarbe der Figur (grau beim Überlegen, mit Goldschein beim Gewinnen), Gesichter gibt es nach Stilvorgabe keine; die Brillen sind die einzige Ausnahme.
- **Bühne:** `src/host/stage.js`, Canvas 2D, logisch 1920 × 1080, auf das Fenster skaliert. Text links auf 124 px Rand, gleitet beim Erscheinen 16 px hoch und blendet ein, verschwindet durch Ausblenden. Kein Foto mehr: alles Weihnachtliche ist mit Tinte gezeichnet und aus denselben Mitteln gebaut (gleichmässige Linie, eine blasse Füllfläche, Knoten wie auf der Systemlinie): Baum mit Stern, Kugeln und Geschenkstapel rechts, eine Lichterkette quer unter der Kopfzeile mit Logo (jedes Lämpchen glimmt in eigenem Tempo und eigener Phase weich auf und ab, in Gold, Rot und den Markenfarben), eine kleine Tanne mit Schneemann links (der Schneemann winkt ab und zu und tritt in der Auflösung zurück, damit die Namen Platz haben), fallende Tinten-Schneeflocken (sechsarmige Sterne) und Punkte, die ganz oben einsetzen und vor der Lichterkette fallen, wenige während des Spiels, mehr im Wartebild und im Finale. Skala wie im Original: ab 0, ausser das Minimum liegt über 50 % des Maximums; Ausreisser werden mit Pfeil gekappt, die Lösung ist immer sichtbar.
- **Logo:** `src/shared/logo-sketch.js` zeichnet die drei Quadrate von berufsbildner.ch von Hand nach: wacklige doppelte Tintenkontur, lockere Schraffur in den Markenfarben (#63AF47 oben rechts, #388583 Mitte, #0067AD unten links), mit festem Zufall, damit es überall gleich aussieht. Einmal als Canvas-Zeichnung auf der Bühne, einmal als SVG im Handy-Kopf und als Favicon beider Seiten. Das saubere Vektor-Logo wird nicht mehr verwendet.
- **Auflösung (≈ 6,3 s):** Zahlenstrahl zeichnet sich (0,5 s), die Figuren springen an ihre Stelle, Verbindungslinien zeigen den genauen Wert (bis 1,5 s); ein roter Pfeil läuft mit mitzählender Zahl zur Lösung (bis 3,55 s); Rot fliesst zum nächsten Knoten und an der Figur hoch (bis 4,2 s); Gewinner leuchten golden, springen, jubeln, das Geschenk springt auf; die Lösung erscheint rechts. Wer nicht geschätzt hat, blendet aus und kommt in der nächsten Runde zurück.
- **Umschläge:** pro Runde im Spielstand (`rounds[i].env = { pid: Nummer, 0 = übersprungen }`), die gerade gezeigte Umschlag-Szene in `envShow`, beim letzten Geschenk `lastStep`; alles in `localStorage`, übersteht ein Neuladen (die Auswahl selbst ist nur Bedienoberfläche und ist nach einem Neuladen wieder zu; der Knopf bietet den Schritt erneut an), «Neues Spiel» löscht es. Die Piktogramme werden unverändert aus `public/kuverts/NN.png` geladen. Auf der Bühne zeichnet sich das Piktogramm von oben nach unten ein, die Figur hält einen Umschlag, wenig Schnee, Musik leiser.
- **Musik:** `src/host/songs.js` (Noten) und `src/host/audio.js` (Sequenzer mit Vorausplanung, Takt für Takt): Spieluhr-Melodie, Wechselbass, leise Akkorde, Schlittenglöckchen auf den Achteln, leichte Kick und Klopfer; die drei Lieder laufen in Schleife. Eigener, leiser Musik-Kanal unter den Effekten; während der Auflösung und beim letzten Geschenk wird er auf rund ein Achtel abgesenkt (Ducking). Startet mit dem ersten Klick oder Tastendruck, «Musik an/aus» und «Effekte an/aus» schalten Hintergrundmusik und Toneffekte getrennt; die Wahl bleibt nach einem Neuladen erhalten.
- **Ton:** Web Audio, alles synthetisiert, nach Stil-Vorgabe klein und gestimmt (D-Dur): Kalimba pro Anmeldung und Schätzung, Marimba pro Sprung, Glockenspiel-Ticks und Luftzug für den Pfeil, Vibraphon-Akkord bei der Lösung, weicher Klatsch pro Händedruck, Harfenlauf im Finale. Startet erst nach dem ersten Klick oder Tastendruck.

## Credits und Lizenzen

- Stil «Stick-figure Explainer» (Nr. 18) und die Strichfiguren-Engine aus [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar) von Lemomo (LemoLab), Quelle `styles/stick-explainer/demo/index.html` und `demo/full.js`: Code unter MIT, angepasst, mit SPDX-Kopf in `src/engine/stick.js`, Lizenztext in `src/engine/LICENSE-MIT.txt`.
- [PeerJS](https://peerjs.com): MIT.
- [node-qrcode](https://github.com/soldair/node-qrcode): MIT.
- [Jost](https://github.com/indestructible-type/Jost) (The Jost Project Authors), gebündelt über `@fontsource/jost`: SIL Open Font License 1.1.
- Piktogramme der Gutschein-Kuverts (`public/kuverts/01.png` … `17.png`): berufsbildner.ch, eigene Gestaltung.
- Töne und Musik: in Web Audio synthetisiert, keine Samples, keine Aufnahmen.
- Hintergrundmusik, eigene Arrangements gemeinfreier Melodien (alle nach D-Dur gesetzt):
  - «Jingle Bells», James Lord Pierpont, erschienen 1857: gemeinfrei (Urheber 1893 gestorben).
  - «We Wish You a Merry Christmas», traditionelles englisches Weihnachtslied (West Country, 16. Jh.): gemeinfrei.
  - «Deck the Halls», traditionelle walisische Melodie «Nos Galan» (16. Jh.): gemeinfrei.

## Offene Punkte und Risiken

- **WLAN im Restaurant:** Gäste-WLANs isolieren oft die Geräte voneinander oder blockieren UDP. Dann läuft die Verbindung nur über die TURN-Server von PeerJS: langsamer, und ohne Garantie, dass sie verfügbar sind. **Notfallplan:** Hotspot vom eigenen Handy einschalten und Laptop sowie alle Handys damit verbinden. Alternativ bleiben die Handys im Mobilfunknetz (nicht im Restaurant-WLAN), und nur der Laptop hängt am Hotspot.
- **Öffentlicher Broker:** `0.peerjs.com` ist ein kostenloser Dienst ohne Zusage zur Verfügbarkeit. Fällt er aus, kann sich niemand neu verbinden (bestehende Verbindungen laufen weiter). Ausweg: eigenen PeerJS-Server betreiben und `?ps=host:port` verwenden.
- **Host-Neuladen auf dem echten Broker:** Der Broker kann die alte Raum-ID bis etwa eine Minute festhalten. Die Moderation zeigt das an und versucht es automatisch weiter. Lokal mit eigenem Server war der Host sofort wieder online.
- **Laptop-Leistung:** Die Bühne ist reines Canvas 2D (keine WebGL-Malerei) und lief im Test mit 60 fps. Den Akku nicht im Stromsparmodus laufen lassen.
- **Viele Gewinner beim Baum:** Ab etwa 8 Personen mit Geschenk stehen die kleinen Figuren beim Baum dicht gedrängt (ohne Namen). Im Finale stehen alle wieder einzeln mit Namen in der Reihe.
- **Ton:** Der Browser gibt Ton erst nach einer Interaktion frei. Vor dem Start einmal klicken oder eine Taste drücken.
- **Ein Host-Tab:** Läuft das Spiel in zwei Tabs gleichzeitig, kämpfen beide um dieselbe Raum-ID. Nur einen `host.html`-Tab offen lassen.
- **Neues Spiel:** erzeugt einen neuen Raumcode. Alle müssen den neuen QR-Code scannen.
- **Fragen:** Die Zahlen stammen aus der Liste im Auftrag (Quelle steht als Notiz bei jeder Frage). Sie wurden hier nicht nochmals geprüft.
- **Handy-Hintergrund:** `public/bg.jpg` ist kein Foto mehr, sondern ein mit `npm run bg` aus der Bühne erzeugtes Standbild (drei Figuren mit Persönlichkeit Hand in Hand neben dem Baum, Tinten-Schnee). Nach Änderungen an der Szene erneut ausführen.
- **Persönlichkeiten sind Zufall:** Die Merkmale hängen nur an der Spieler-ID. Zwei Personen können sich daher ähnlich sehen (z. B. beide mit Zipfelmütze); wer das Handy wechselt oder den Speicher löscht, bekommt eine neue Figur.

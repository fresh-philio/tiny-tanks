# Tiny Tanks v0.2.0

3D-Panzerspiel als PWA (Three.js + Vite). Spielzeug-Optik mit Bauklötzen auf Holzboden, Einzelspieler.

## Entwickeln
```
npm install
npm run dev       # lokaler Dev-Server
npm test          # Level-Generator-Tests
npm run build     # Produktions-Build in dist/
```
Debug-Overlay mit Level-Seed: `?debug=1` an die URL hängen.

## Deployment (GitHub Pages)
1. Repo auf GitHub anlegen, Code auf `main` pushen.
2. Settings → Pages → Source: **GitHub Actions**.
3. `.github/workflows/deploy.yml` baut und veröffentlicht bei jedem Push.

`base` ist `./`, funktioniert also unter jedem Repo-Pfad.

## Steuerung
- **Desktop:** WASD/Pfeiltasten fahren, Maus zielt, Linksklick (oder Leertaste) schießt, Esc/P Pause.
- **Handy:** Ein Stick zum Fahren und Zielen (Turm folgt der Zugrichtung, Wanne fährt in 4 Richtungen) plus Feuer-Button. Optional zwei Sticks. Seite, Größe und Abstände unter Einstellungen.
- **Panzer-Tempo** (Langsam/Normal/Schnell) gilt für alle Panzer, Spieler und CPU.

## Zwei Spieler (lokal, eine Tastatur)
Im Hauptmenü unter **Zwei Spieler**:
- **Koop gegen CPU:** beide kämpfen zusammen gegen die Bots (ein Bot mehr als solo). Kein Friendly Fire zwischen den Spielern, eigene Abpraller treffen weiterhin. Game Over, wenn beide tot sind. Eigene Highscore-Liste (Reiter "Koop").
- **Duell:** symmetrische Arena ohne Bots, Kugeln treffen auch den Gegner, wer zuerst 3 Runden gewinnt, gewinnt das Match. Gleichzeitiger Treffer = Unentschieden, Runde wird wiederholt.
- **Tasten:** Spieler 1 WASD + Leertaste, Spieler 2 Pfeiltasten + Enter. Zielen wählbar: *Turm folgt Fahrtrichtung* oder *Turm separat drehen* (P1 Q/E, P2 `,` und `.`).

## Gegnertypen
| Farbe | Typ | Eigenschaft |
|---|---|---|
| Braun | Anfänger | langsam, schießt selten, weicht nicht aus |
| Grau | Standard | ausgewogen |
| Grün | Flitzer | sehr schnell, feuert oft |
| Rot | Schwer | eine dicke Kugel, zerstört Stein in einem Treffer |

Bot-Kugeln treffen auch andere Bots (Friendly Fire).

## Struktur
- `src/level.js` prozeduraler Generator (seedbasiert, Flood-Fill-Garantie)
- `src/sim.js` Spiellogik, `src/ai.js` CPU, `src/bullet.js` Abpraller
- `src/render.js` + `src/textures.js` Rendering, prozedurale Texturen
- `src/audio.js` synthetische Sounds, `src/input.js` Eingabe, `src/main.js` Menüs/Loop

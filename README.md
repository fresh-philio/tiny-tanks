# Tiny Tanks v0.1.0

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
- **Handy:** Steuerkreuz + Ziel-Joystick (links), Feuer-Button (rechts). Anordnung, Größe und Abstände unter Einstellungen.

## Struktur
- `src/level.js` prozeduraler Generator (seedbasiert, Flood-Fill-Garantie)
- `src/sim.js` Spiellogik, `src/ai.js` CPU, `src/bullet.js` Abpraller
- `src/render.js` + `src/textures.js` Rendering, prozedurale Texturen
- `src/audio.js` synthetische Sounds, `src/input.js` Eingabe, `src/main.js` Menüs/Loop

import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { Renderer } from './render.js';
import { World, levelScore } from './sim.js';
import { generateLevel } from './level.js';
import { Input, applyTouchLayout } from './input.js';
import { Sfx } from './audio.js';
import { randomSeed } from './rng.js';
import { SIM_DT, VERSION, DIFFICULTY_KEYS, DIFFICULTIES, PLAYER } from './config.js';
import { loadSettings, saveSettings, loadScores, addScore } from './storage.js';

registerSW({ immediate: true });

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');

const settings = loadSettings();
const canvas = $('#game');
const renderer = new Renderer(canvas);
const sfx = new Sfx();
sfx.muted = settings.muted;
const touchRoot = $('#touch');
const input = new Input({ canvas, renderer, touchRoot });

const isCoarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

const game = {
  mode: 'menu', // menu | playing | paused
  world: null,
  level: 1,
  seed: 0,
  runScore: 0,
  lastLevelScore: 0,
  orientation: 'landscape',
  prevMode: 'menu',
  bannerTimer: 0,
};

$('#ver').textContent = 'v' + VERSION;

// ---------- screens ----------
const screens = ['menu', 'settings', 'scores', 'pause', 'win', 'lose'];
function show(name) {
  for (const s of screens) $('#' + s).classList.toggle('hidden', s !== name);
}
function hideAll() {
  for (const s of screens) $('#' + s).classList.add('hidden');
}

function currentOrientation() {
  return window.innerHeight > window.innerWidth ? 'portrait' : 'landscape';
}

function startIdleBackdrop() {
  const orientation = currentOrientation();
  const lv = generateLevel({ seed: randomSeed(), orientation, level: 3 });
  game.world = new World(lv, settings.difficulty, { idle: true });
  renderer.setLevel(game.world);
  renderer.resize(window.innerWidth, window.innerHeight);
}

function startLevel(seed, level) {
  game.orientation = currentOrientation();
  game.seed = seed;
  game.level = level;
  const lv = generateLevel({ seed, orientation: game.orientation, level });
  game.world = new World(lv, settings.difficulty);
  renderer.setLevel(game.world);
  renderer.resize(window.innerWidth, window.innerHeight);
  input.reset();
  game.mode = 'playing';
  hideAll();
  $('#hud').classList.remove('hidden');
  $('#touch').classList.toggle('hidden', !isCoarse && !input.touchMode);
  updateHud();
  showBanner(level === 1 && game.runScore === 0 ? 'Los geht\'s!' : 'Level ' + level, 1.3);
}

function endRun() {
  if (game.runScore > 0) {
    addScore(settings.difficulty, {
      score: game.runScore,
      level: game.level,
      date: Date.now(),
    });
  }
  game.runScore = 0;
}

function toMenu() {
  endRun();
  game.mode = 'menu';
  game.level = 1;
  $('#hud').classList.add('hidden');
  $('#touch').classList.add('hidden');
  hideAll();
  show('menu');
  startIdleBackdrop();
}

function showBanner(text, secs) {
  const b = $('#banner');
  b.textContent = text;
  b.classList.remove('hidden');
  game.bannerTimer = secs;
}

function updateHud() {
  const w = game.world;
  $('#hud-level').textContent = 'Level ' + game.level + ' · ' + DIFFICULTIES[settings.difficulty].label;
  $('#hud-enemies').textContent = 'Gegner ' + (w ? w.enemies().length : 0);
  $('#btn-mute').textContent = settings.muted ? '🔇' : '🔊';
  const seed = $('#hud-seed');
  seed.classList.toggle('hidden', !DEBUG);
  if (DEBUG) seed.textContent = 'seed ' + game.seed + ' ' + game.orientation;
}

function pauseGame() {
  if (game.mode !== 'playing') return;
  game.mode = 'paused';
  input.reset();
  show('pause');
}

function resumeGame() {
  if (game.mode !== 'paused') return;
  game.mode = 'playing';
  hideAll();
  last = performance.now();
}

input.onPause = () => {
  if (game.mode === 'playing') pauseGame();
  else if (game.mode === 'paused' && !$('#pause').classList.contains('hidden')) resumeGame();
};

// ---------- menu wiring ----------
function setSeg(segId, attr, value) {
  for (const b of document.querySelectorAll(`${segId} button`)) b.classList.toggle('on', b.dataset[attr] === value);
}

function syncSettingsUi() {
  setSeg('#seg-diff', 'diff', settings.difficulty);
  $('#set-sound').checked = !settings.muted;
  $('#set-aim').checked = settings.aimDots;
  setSeg('#seg-side', 'v', settings.stickSide);
  setSeg('#seg-order', 'v', settings.order);
  $('#set-scale').value = settings.scale;
  $('#set-gap').value = settings.gap;
  $('#set-margin').value = settings.margin;
  applyTouchLayout(touchRoot, settings);
  renderer.showAim = settings.aimDots;
  sfx.setMuted(settings.muted);
  updateHud();
}

function persist() {
  saveSettings(settings);
  syncSettingsUi();
}

function renderScores(diff, highlight) {
  setSeg('#seg-scorediff', 'diff', diff);
  const list = loadScores()[diff] || [];
  const ol = $('#score-list');
  ol.innerHTML = '';
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Noch keine Einträge';
    ol.appendChild(li);
    return;
  }
  list.forEach((e, i) => {
    const li = document.createElement('li');
    const d = new Date(e.date).toLocaleDateString('de-DE');
    li.innerHTML = `${d} · Level ${e.level}<span>${e.score}</span>`;
    if (i === highlight) li.className = 'me';
    ol.appendChild(li);
  });
}

let settingsReturn = 'menu';
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('button, input');
  if (!t) return;
  sfx.unlock();
  const act = t.dataset && t.dataset.act;
  if (t.closest('#seg-diff') && t.dataset.diff) {
    settings.difficulty = t.dataset.diff;
    persist();
    return;
  }
  if (t.closest('#seg-scorediff') && t.dataset.diff) {
    renderScores(t.dataset.diff);
    return;
  }
  if (t.closest('#seg-side')) {
    settings.stickSide = t.dataset.v;
    persist();
    return;
  }
  if (t.closest('#seg-order')) {
    settings.order = t.dataset.v;
    persist();
    return;
  }
  if (t.id === 'btn-pause') return pauseGame();
  if (t.id === 'btn-mute') {
    settings.muted = !settings.muted;
    persist();
    return;
  }
  if (t.id === 'btn-preview') {
    document.body.classList.add('previewing');
    $('#touch').classList.remove('hidden');
    const bar = document.createElement('div');
    bar.id = 'preview-bar';
    bar.innerHTML = '<button class="btn primary">Fertig</button>';
    bar.querySelector('button').onclick = () => {
      document.body.classList.remove('previewing');
      bar.remove();
      if (game.mode === 'menu') $('#touch').classList.add('hidden');
    };
    document.body.appendChild(bar);
    return;
  }
  if (!act) return;
  switch (act) {
    case 'play':
      game.runScore = 0;
      startLevel(randomSeed(), 1);
      break;
    case 'scores':
      renderScores(settings.difficulty);
      show('scores');
      break;
    case 'settings':
      settingsReturn = 'menu';
      syncSettingsUi();
      show('settings');
      break;
    case 'settings-pause':
      settingsReturn = 'pause';
      syncSettingsUi();
      show('settings');
      break;
    case 'back':
      show(settingsReturn === 'pause' && !$('#settings').classList.contains('hidden') ? 'pause' : 'menu');
      settingsReturn = 'menu';
      break;
    case 'resume':
      resumeGame();
      break;
    case 'retry':
      startLevel(game.seed, game.level);
      break;
    case 'newlevel':
      startLevel(randomSeed(), game.level);
      break;
    case 'next':
      startLevel(randomSeed(), game.level + 1);
      break;
    case 'quit':
      toMenu();
      break;
    default:
  }
});
$('#set-sound').addEventListener('change', (e) => {
  settings.muted = !e.target.checked;
  persist();
});
$('#set-aim').addEventListener('change', (e) => {
  settings.aimDots = e.target.checked;
  persist();
});
for (const [id, key] of [['#set-scale', 'scale'], ['#set-gap', 'gap'], ['#set-margin', 'margin']]) {
  $(id).addEventListener('input', (e) => {
    settings[key] = Number(e.target.value);
    persist();
  });
}
window.addEventListener('pointerdown', () => sfx.unlock(), { passive: true });
window.addEventListener('keydown', () => sfx.unlock());

// ---------- loop ----------
let last = performance.now();
let acc = 0;

function handleEvents(world) {
  for (const ev of world.events) {
    sfx.handle(ev, world);
    renderer.handleEvent(ev, world);
    if (ev.type === 'won') onWon();
    else if (ev.type === 'lost') onLost();
  }
  world.events.length = 0;
}

function onWon() {
  const w = game.world;
  const s = levelScore(w.stats, w.player.hp);
  game.runScore += s;
  game.lastLevelScore = s;
  const time = w.stats.time.toFixed(1);
  $('#win-stats').innerHTML =
    `Zeit: <b>${time} s</b><br>Treffer: <b>${w.stats.hits}</b><br>Herzen übrig: <b>${w.player.hp} / ${PLAYER.hp}</b><br>` +
    `Level-Punkte: <b>${s}</b><br>Gesamt: <b>${game.runScore}</b>`;
  game.mode = 'ended';
  input.reset();
  $('#banner').classList.add('hidden');
  show('win');
}

function onLost() {
  const w = game.world;
  const total = game.runScore;
  const entry = { score: total, level: game.level, date: Date.now() };
  $('#lose-stats').innerHTML =
    `Erreicht: <b>Level ${game.level}</b><br>Gegner zerstört: <b>${w.stats.kills}</b><br>Punkte: <b>${total}</b>`;
  if (total > 0) addScore(settings.difficulty, entry);
  game.runScore = 0;
  game.mode = 'ended';
  input.reset();
  $('#banner').classList.add('hidden');
  show('lose');
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1;
  const w = game.world;
  if (!w) return;

  if (game.mode === 'playing') {
    acc += dt;
    while (acc >= SIM_DT) {
      acc -= SIM_DT;
      const inp = input.poll(w.player);
      w.step(SIM_DT, inp);
      handleEvents(w);
      if (game.mode !== 'playing') break;
    }
    if (game.bannerTimer > 0) {
      game.bannerTimer -= dt;
      if (game.bannerTimer <= 0) $('#banner').classList.add('hidden');
    }
    $('#hud-enemies').textContent = 'Gegner ' + w.enemies().length;
    renderer.sync(w, dt);
  } else if (game.mode === 'menu') {
    w.step(SIM_DT, {});
    renderer.sync(w, dt);
  } else {
    renderer.sync(w, 0);
  }
  renderer.render();
}

function onResize() {
  renderer.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 120));

// Pause when the tab is hidden.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.mode === 'playing') pauseGame();
});

syncSettingsUi();
startIdleBackdrop();
show('menu');
requestAnimationFrame(frame);

// Test/debug hook
window.__tt = { game, settings, renderer, startLevel, input, sfx };

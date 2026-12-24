'use strict';
/* global ICONS, BRAND_PATHS, brandOf */
/**
 * Realistische Gerätevorschau: zeichnet je Gerätetyp eine Silhouette (Tastatur, Maus, Lüfter, RAM, GPU …)
 * und lässt die LEDs mit weichem Glow darauf leuchten.
 */
const TYPE_INFO = {
  keyboard: { label: 'Tastatur', cat: 'Peripherie', icon: 'keyboard' },
  keypad: { label: 'Keypad', cat: 'Peripherie', icon: 'keyboard' },
  mouse: { label: 'Maus', cat: 'Peripherie', icon: 'mouse' },
  mousepad: { label: 'Mauspad', cat: 'Peripherie', icon: 'mousepad' },
  headset: { label: 'Headset', cat: 'Peripherie', icon: 'headset' },
  speaker: { label: 'Lautsprecher', cat: 'Peripherie', icon: 'speaker' },
  microphone: { label: 'Mikrofon', cat: 'Peripherie', icon: 'mic' },
  monitor: { label: 'Monitor', cat: 'Peripherie', icon: 'monitor' },
  laptop: { label: 'Laptop', cat: 'Peripherie', icon: 'monitor' },
  gamepad: { label: 'Controller', cat: 'Peripherie', icon: 'gamepad' },
  motherboard: { label: 'Mainboard', cat: 'PC-Komponenten', icon: 'board' },
  gpu: { label: 'Grafikkarte', cat: 'PC-Komponenten', icon: 'gpu' },
  ram: { label: 'Arbeitsspeicher', cat: 'PC-Komponenten', icon: 'ram' },
  fan: { label: 'Lüfter', cat: 'PC-Komponenten', icon: 'fan' },
  cooler: { label: 'CPU-Kühler / AIO', cat: 'PC-Komponenten', icon: 'pump' },
  case: { label: 'Gehäuse', cat: 'PC-Komponenten', icon: 'board' },
  storage: { label: 'Speicher', cat: 'PC-Komponenten', icon: 'ram' },
  ledstrip: { label: 'LED-Strip', cat: 'Beleuchtung', icon: 'strip' },
  light: { label: 'Lampe', cat: 'Beleuchtung', icon: 'bulb' },
  panels: { label: 'Licht-Panels', cat: 'Beleuchtung', icon: 'panels' },
  matrix: { label: 'LED-Matrix', cat: 'Beleuchtung', icon: 'panels' },
  other: { label: 'Gerät', cat: 'Sonstiges', icon: 'devices' },
};
const CATEGORIES = ['Peripherie', 'PC-Komponenten', 'Beleuchtung', 'Sonstiges'];
const typeInfo = (t) => TYPE_INFO[t] || TYPE_INFO.other;

Object.assign(ICONS, {
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h0M10 10h0M14 10h0M18 10h0M6 14h0M18 14h0M10 14h4"/>',
  mouse: '<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 6v4"/>',
  mic: '<rect x="8" y="2" width="8" height="13" rx="4"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  mousepad: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M5 16h14"/>',
  headset: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><rect x="2" y="14" width="5" height="7" rx="2"/><rect x="17" y="14" width="5" height="7" rx="2"/>',
  speaker: '<rect x="5" y="2" width="14" height="20" rx="2"/><circle cx="12" cy="14" r="4"/><path d="M12 6h0"/>',
  gamepad: '<path d="M6 12h4M8 10v4M15 13h0M18 11h0"/><rect x="2" y="6" width="20" height="12" rx="6"/>',
  board: '<rect x="3" y="3" width="18" height="18" rx="2"/><rect x="7" y="7" width="6" height="6"/><path d="M16 7v10M7 17h6"/>',
  gpu: '<rect x="2" y="7" width="20" height="10" rx="2"/><circle cx="8" cy="12" r="3"/><circle cx="16" cy="12" r="3"/><path d="M4 17v3"/>',
  ram: '<rect x="3" y="7" width="18" height="10" rx="1"/><path d="M7 7V4M11 7V4M15 7V4M19 17v3M5 17v3M8 11h8"/>',
  fan: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="12" cy="12" r="2"/><path d="M12 10c0-3 1-5 4-5M14 12c3 0 5 1 5 4M12 14c0 3-1 5-4 5M10 12c-3 0-5-1-5-4"/>',
  pump: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 3v2M12 19v2"/>',
  strip: '<rect x="2" y="10" width="20" height="4" rx="1"/><path d="M5 12h0M9 12h0M13 12h0M17 12h0"/>',
  bulb: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 1 4 12.7V17H8v-2.3A7 7 0 0 1 12 2z"/>',
  panels: '<path d="M12 2l5 3v6l-5 3-5-3V5zM7 11l5 3v6l-5 3-5-3v-6zM17 11l5 3v6l-5 3-5-3v-6z"/>',
});

/**
 * Aufbau je Gerät (SHAPES): aspect/pad = Maße · under = Licht hinter dem Gerät · base = Gehäuse (zwischengespeichert)
 * glow = Licht auf dem Gehäuse · top = Teile über dem Licht (zwischengespeichert) · lit = selbstleuchtende Teile
 * env: { n, col(i), along(u) = Farbe bei 0…1 entlang der LEDs, avg, t, dev }
 */
const DevViz = {
  _layers: new Map(),
  /** Durchschnittsfarbe (für Akzent-Icon) */
  avg(colors) {
    if (!colors || !colors.length) return [90, 90, 120];
    let r = 0, g = 0, b = 0; const n = colors.length / 3;
    for (let i = 0; i < colors.length; i += 3) { r += colors[i]; g += colors[i + 1]; b += colors[i + 2]; }
    return [r / n, g / n, b / n];
  },
  draw(cv, dev, colors, t = performance.now() / 1000) {
    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const n = dev.leds.length;
    const col = (i) => (colors && i * 3 + 2 < colors.length ? [colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]] : colors ? [0, 0, 0] : [55, 55, 75]);
    const along = (u) => { if (!n) return [0, 0, 0]; const x = Math.max(0, Math.min(1, u)) * (n - 1), i = Math.floor(x); return mix(col(i), col(Math.min(n - 1, i + 1)), x - i); };
    const env = { n, col, along, avg: this.avg(colors), t, dev };
    const S = this.shapeFor(dev); const b = this.fit(W, H - 18, S.aspect, S.pad ?? 16); // unten Platz für die Schildchen
    // Licht fällt auf den „Tisch“
    const halo = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.6);
    halo.addColorStop(0, rgba(env.avg, 0.26)); halo.addColorStop(1, rgba(env.avg, 0));
    ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H);
    const add = (fn) => { if (!fn) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; fn(ctx, b, env); ctx.restore(); };
    const layer = this.layer(dev, S, b, W, H, dpr);
    add(S.under);
    ctx.drawImage(layer.base, 0, 0, W, H);
    add(S.glow);
    if (S.move) { ctx.save(); S.move(ctx, b, env); ctx.restore(); }
    if (layer.top) ctx.drawImage(layer.top, 0, 0, W, H);
    if (S.lit) { ctx.save(); S.lit(ctx, b, env); ctx.restore(); }
  },
  /** Gehäuseteile ändern sich nicht → einmal zeichnen und wiederverwenden */
  layer(dev, S, b, W, H, dpr) {
    const key = [W, H, dpr, dev.type, dev.name, dev.leds.length, dev.aspect].join('|');
    const old = this._layers.get(dev.id); if (old && old.key === key) return old;
    const make = (fn) => { if (!fn) return null; const c = document.createElement('canvas'); c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); fn(x, b, dev); return c; };
    const l = { key, base: make(S.base || (() => {})), top: make(S.top) };
    this._layers.set(dev.id, l); return l;
  },
  fit(W, H, aspect, pad) {
    let w = W - pad * 2, hh = H - pad * 2;
    if (w / hh > aspect) w = hh * aspect; else hh = w / aspect;
    return { x: (W - w) / 2, y: (H - hh) / 2, w, h: hh };
  },
  _shapes: new WeakMap(),
  shapeFor(dev) { let s = this._shapes.get(dev); if (!s) { s = this.pick(dev); this._shapes.set(dev, s); } return s; },
  pick(dev) {
    const n = dev.leds.length, t = dev.type;
    const linear = n > 1 && dev.leds.every((p) => Math.abs(p.y - dev.leds[0].y) < 1e-6);
    if (t === 'keyboard' || t === 'keypad') return SHAPES.keyboard(dev);
    if (t === 'microphone' || /quadcast|duocast|solocast|mikrofon|microphone/i.test(dev.name)) return SHAPES.microphone;
    if (t === 'monitor' || t === 'laptop' || (t === 'other' && /\b(XG|PG|VG)\d{2}|monitor|display/i.test(dev.name))) return SHAPES.monitor;
    if (t === 'fan') return SHAPES.fan(dev);
    if (t === 'cooler') return SHAPES.pump;
    if (t === 'motherboard' && linear && n > 12) return SHAPES.strip;
    if (t === 'light') return n <= 3 ? SHAPES.bulb : SHAPES.strip;
    if (t === 'panels') return SHAPES.panels(dev);
    if (t === 'matrix') return SHAPES.matrix(dev);
    if (t === 'motherboard') return SHAPES.board;
    if (['mouse', 'mousepad', 'headset', 'ram', 'gpu'].includes(t)) return SHAPES[t];
    if (t === 'ledstrip' || linear) return SHAPES.strip;
    return SHAPES.generic(dev);
  },
};

// ---------------- Zeichen-Helfer ----------------
const TAU = Math.PI * 2;
function rgba(c, a) { return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; }
function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
function lighten(c, k) { return mix(c, [255, 255, 255], k); }
/** Farbe einer leuchtenden Fläche: bei Schwarz bleibt mattes, unbeleuchtetes Plastik sichtbar */
function lamp(c, k = 0.3, off = [46, 49, 62]) { const m = Math.max(c[0], c[1], c[2]) / 255; return mix(off, lighten(c, k), Math.min(1, m * 1.4)); }
function inset(r, d) { return { x: r.x + d, y: r.y + d, w: r.w - d * 2, h: r.h - d * 2 }; }
function rrect(ctx, r, rad) { ctx.beginPath(); ctx.roundRect(r.x, r.y, Math.max(0, r.w), Math.max(0, r.h), rad); }
function vgrad(ctx, y0, y1, ...stops) { const g = ctx.createLinearGradient(0, y0, 0, y1); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); return g; }
function hglow(ctx, x0, x1, env, a, k = 0) { const g = ctx.createLinearGradient(x0, 0, x1, 0); for (let i = 0; i <= 12; i++) { const c = env.along(i / 12); g.addColorStop(i / 12, rgba(k ? lamp(c, k) : c, a)); } return g; }
function blob(ctx, x, y, r, c, a = 0.5) { if (c[0] + c[1] + c[2] < 6) return; const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(c, a)); g.addColorStop(1, rgba(c, 0)); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
function shell(ctx, r, rad, top = '#2b2e40', bottom = '#11131d') {
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 5; ctx.fillStyle = vgrad(ctx, r.y, r.y + r.h, top, bottom); rrect(ctx, r, rad); ctx.fill(); ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1; rrect(ctx, inset(r, 0.5), rad); ctx.stroke();
}
function screw(ctx, x, y, r) { ctx.fillStyle = '#4a4e62'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.strokeStyle = '#1a1c27'; ctx.lineWidth = Math.max(0.6, r * 0.35); ctx.beginPath(); ctx.moveTo(x - r * 0.6, y); ctx.lineTo(x + r * 0.6, y); ctx.moveTo(x, y - r * 0.6); ctx.lineTo(x, y + r * 0.6); ctx.stroke(); }
function logo(ctx, dev, cx, cy, size, fill) { const id = brandOf(dev); if (!id) return false; ctx.save(); ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(size / 24, size / 24); ctx.fillStyle = fill; ctx.fill(new Path2D(BRAND_PATHS[id])); ctx.restore(); return true; }
/** Lüfterrad mit geschwungenen Blättern */
function blades(ctx, cx, cy, R, rot, count, c0, c1) {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
  const g = ctx.createRadialGradient(0, 0, R * 0.25, 0, 0, R); g.addColorStop(0, c0); g.addColorStop(1, c1); ctx.fillStyle = g; ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 0.7;
  const w = (TAU / count) * 0.72;
  for (let k = 0; k < count; k++) {
    ctx.beginPath(); ctx.moveTo(R * 0.26, 0);
    ctx.quadraticCurveTo(R * 0.62, R * 0.02, R * Math.cos(0.55), R * Math.sin(0.55));
    ctx.arc(0, 0, R, 0.55, 0.55 + w * 0.8);
    ctx.quadraticCurveTo(R * 0.5 * Math.cos(w + 0.1), R * 0.6 * Math.sin(w + 0.1), R * 0.26 * Math.cos(w), R * 0.26 * Math.sin(w));
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.rotate(TAU / count);
  }
  ctx.restore();
}

// ---------------- Tastatur-Layout ----------------
/** Tasten: [LED-Namen aus OpenRGB, x, y, Breite, Höhe, Beschriftung] in Tasteneinheiten */
const KEYS = (() => {
  const de = /^de/i.test(navigator.language || 'de'); const k = [];
  const add = (names, x, y, w = 1, hh = 1, label = '') => k.push({ names: [].concat(names).map((s) => s.toLowerCase()), x, y, w, h: hh, label });
  const row = (list, x, y) => list.forEach((e, i) => { const [n, l] = Array.isArray(e) ? e : [e, e]; add(n, x + i, y, 1, 1, l); });
  const L = (us, d) => (de ? d : us);
  add('Escape', 0, 0, 1, 1, 'Esc');
  for (let i = 1; i <= 12; i++) add('F' + i, i + 1 + (i > 4 ? 0.5 : 0) + (i > 8 ? 0.5 : 0), 0, 1, 1, 'F' + i);
  row([['Print Screen', ''], ['Scroll Lock', ''], ['Pause/Break', '']], 15.25, 0);
  row([['`', L('`', '^')], '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', [['-', 'ß'], L('-', 'ß')], [['=', '+', '´ `'], L('=', '´')]], 0, 1.25);
  add('Backspace', 13, 1.25, 2, 1, '←'); row([['Insert', ''], ['Home', ''], ['Page Up', '']], 15.25, 1.25);
  add('Tab', 0, 2.25, 1.5, 1, '⇥'); row(['Q', 'W', 'E', 'R', 'T', ['Y', L('Y', 'Z')], 'U', 'I', 'O', 'P', [['[', 'Ü'], L('[', 'Ü')], [[']', '+ ?'], L(']', '+')]], 1.5, 2.25);
  row([['Delete', ''], ['End', ''], ['Page Down', '']], 15.25, 2.25);
  add('Caps Lock', 0, 3.25, 1.75, 1, '⇪'); row(['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', [[';', 'Ö'], L(';', 'Ö')], [["'", 'Ä'], L("'", 'Ä')]], 1.75, 3.25);
  if (de) {
    add(['#', '\\ (ANSI)'], 12.75, 3.25, 1, 1, '#'); add(['Enter (ISO)', 'Enter'], 13.75, 2.25, 1.25, 2, '↵');
    add('Left Shift', 0, 4.25, 1.25, 1, '⇧'); add(['\\ (ISO)', '< >', '\\', 'Left Shift'], 1.25, 4.25, 1, 1, '<');
  } else { add(['\\ (ANSI)', '\\'], 13.5, 2.25, 1.5, 1, '\\'); add(['Enter', 'Enter (ISO)'], 12.75, 3.25, 2.25, 1, '↵'); add('Left Shift', 0, 4.25, 2.25, 1, '⇧'); }
  row([['Z', L('Z', 'Y')], 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', ['/', L('/', '-')]], 2.25, 4.25);
  add('Right Shift', 12.25, 4.25, 2.75, 1, '⇧'); add('Up Arrow', 16.25, 4.25, 1, 1, '↑');
  add('Left Control', 0, 5.25, 1.25); add('Left Windows', 1.25, 5.25, 1.25); add('Left Alt', 2.5, 5.25, 1.25); add('Space', 3.75, 5.25, 6.25);
  add('Right Alt', 10, 5.25, 1.25); add(['Right Windows', 'Right Fn'], 11.25, 5.25, 1.25); add(['Menu', 'Right Fn'], 12.5, 5.25, 1.25); add('Right Control', 13.75, 5.25, 1.25);
  row([['Left Arrow', '←'], ['Down Arrow', '↓'], ['Right Arrow', '→']], 15.25, 5.25);
  const N = (s) => 'Number Pad ' + s;
  row([['Num Lock', ''], [N('/'), '/'], [N('*'), '*'], [N('-'), '-']], 18.5, 1.25); row([[N('7'), '7'], [N('8'), '8'], [N('9'), '9']], 18.5, 2.25); row([[N('4'), '4'], [N('5'), '5'], [N('6'), '6']], 18.5, 3.25); row([[N('1'), '1'], [N('2'), '2'], [N('3'), '3']], 18.5, 4.25);
  add(N('+'), 21.5, 2.25, 1, 2, '+'); add(N('Enter'), 21.5, 4.25, 1, 2, '↵'); add(N('0'), 18.5, 5.25, 2, 1, '0'); add(N('.'), 20.5, 5.25, 1, 1, L('.', ','));
  return k;
})();
/** Ordnet jeder Taste ihre LED zu: über den LED-Namen, sonst über die nächstgelegene Position */
function mapKeys(dev) {
  const names = new Map(); (dev.ledNames || []).forEach((s, i) => { const m = /^Key: (.+)$/i.exec(s || ''); if (m && !names.has(m[1].toLowerCase())) names.set(m[1].toLowerCase(), i); });
  if (names.size >= 40) {
    const used = new Set(); const hasPad = [...names.keys()].some((s) => s.startsWith('number pad')), hasNav = names.has('insert') || names.has('delete'); const W = hasPad ? 22.5 : hasNav ? 18.25 : 15;
    const keys = KEYS.filter((k) => k.x + k.w <= W + 0.01).map((k) => { const nm = k.names.find((s) => names.has(s)); const led = nm === undefined ? -1 : names.get(nm); if (led >= 0) used.add(led); return { ...k, led }; });
    return { W, keys, rest: dev.leds.map((_, i) => i).filter((i) => !used.has(i) && !/^Key: /i.test(dev.ledNames[i] || '')) };
  }
  const W = dev.type === 'keypad' ? 0 : (dev.aspect && dev.aspect < 2.9) ? 18.25 : 22.5; if (!W) return null;
  return { W, rest: [], keys: KEYS.filter((k) => k.x + k.w <= W + 0.01).map((k) => { const x = (k.x + k.w / 2 - 0.5) / (W - 1), y = (k.y + k.h / 2 - 0.5) / 5.25; let led = -1, d = 1e9; dev.leds.forEach((p, i) => { const q = (p.x - x) ** 2 * 9 + (p.y - y) ** 2; if (q < d) { d = q; led = i; } }); return { ...k, led }; }) };
}

const SHAPES = {
  keyboard(dev) {
    const M = mapKeys(dev); if (!M) return SHAPES.matrix(dev);
    const HU = 6.25, m = 0.42; // Rand in Tasteneinheiten
    const geo = (b) => { const u = b.w / (M.W + m * 2); return { u, at: (k) => ({ x: b.x + (k.x + m) * u, y: b.y + (k.y + m) * u, w: k.w * u, h: k.h * u }) }; };
    return {
      aspect: (M.W + m * 2) / (HU + m * 2), pad: 12,
      under: (ctx, b, env) => { // Unterbodenlicht: übrige LEDs gleichmäßig um das Gehäuse
        const c = M.rest.length; if (!c) return; const per = 2 * (b.w + b.h);
        for (let i = 0; i < c; i++) { let p = ((i + 0.5) / c) * per, x, y; if (p < b.w) { x = b.x + p; y = b.y; } else if ((p -= b.w) < b.h) { x = b.x + b.w; y = b.y + p; } else if ((p -= b.h) < b.w) { x = b.x + b.w - p; y = b.y + b.h; } else { x = b.x; y = b.y + b.h - (p - b.w); } blob(ctx, x, y, 20, env.col(M.rest[i]), 0.6); }
      },
      base: (ctx, b) => { shell(ctx, b, 5, '#34374a', '#161822'); const p = inset(b, geo(b).u * 0.26); ctx.fillStyle = '#08090e'; rrect(ctx, p, 3); ctx.fill(); },
      glow: (ctx, b, env) => { const g = geo(b); rrect(ctx, b, 5); ctx.clip(); for (const k of M.keys) if (k.led >= 0) { const r = g.at(k), c = env.col(k.led), steps = Math.max(1, Math.round(r.w / g.u / 1.5)); for (let s = 0; s < steps; s++) blob(ctx, r.x + (r.w * (s + 0.5)) / steps, r.y + r.h / 2, g.u * 1.05, c, 0.95); } },
      top: (ctx, b) => {
        const g = geo(b), gap = g.u * 0.07;
        for (const k of M.keys) {
          const r = inset(g.at(k), gap); // Kappe: dunkle Flanken, hellere gewölbte Oberseite
          ctx.fillStyle = vgrad(ctx, r.y, r.y + r.h, '#2a2c39', '#101118'); rrect(ctx, r, g.u * 0.16); ctx.fill();
          const f = { x: r.x + g.u * 0.1, y: r.y + g.u * 0.05, w: r.w - g.u * 0.2, h: r.h - g.u * 0.22 };
          ctx.fillStyle = vgrad(ctx, f.y, f.y + f.h, '#3d4052', '#262836'); rrect(ctx, f, g.u * 0.13); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(f.x + g.u * 0.1, f.y, f.w - g.u * 0.2, 0.6);
        }
      },
      lit: (ctx, b, env) => {
        const g = geo(b); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `600 ${g.u * 0.46}px "Segoe UI", sans-serif`; const small = `600 ${g.u * 0.36}px "Segoe UI", sans-serif`, big = ctx.font;
        for (const k of M.keys) {
          if (k.led < 0) continue; const r = g.at(k); ctx.fillStyle = rgba(lamp(env.col(k.led), 0.35, [104, 108, 128]), 1); const cx = r.x + r.w / 2, cy = r.y + r.h / 2 - g.u * 0.07;
          if (k.label) { ctx.font = k.label.length > 1 ? small : big; ctx.fillText(k.label, cx, cy); } else if (k.w > 3) ctx.fillRect(cx - r.w * 0.3, cy, r.w * 0.6, 0.9); else ctx.fillRect(cx - g.u * 0.17, cy - 0.5, g.u * 0.34, 1);
        }
      },
    };
  },
  mouse: {
    aspect: 0.6, pad: 10,
    path(ctx, b) { const X = (u) => b.x + b.w * u, Y = (v) => b.y + b.h * v; ctx.beginPath(); ctx.moveTo(X(0.5), Y(0)); ctx.bezierCurveTo(X(0.82), Y(0), X(0.93), Y(0.1), X(0.92), Y(0.32)); ctx.bezierCurveTo(X(0.9), Y(0.46), X(1), Y(0.56), X(1), Y(0.74)); ctx.bezierCurveTo(X(1), Y(0.93), X(0.76), Y(1), X(0.5), Y(1)); ctx.bezierCurveTo(X(0.24), Y(1), X(0), Y(0.93), X(0), Y(0.74)); ctx.bezierCurveTo(X(0), Y(0.56), X(0.1), Y(0.46), X(0.08), Y(0.32)); ctx.bezierCurveTo(X(0.07), Y(0.1), X(0.18), Y(0), X(0.5), Y(0)); ctx.closePath(); },
    under: (ctx, b, env) => { blob(ctx, b.x + b.w / 2, b.y + b.h * 0.7, b.w * 1.1, env.avg, 0.4); },
    base: (ctx, b) => {
      const X = (u) => b.x + b.w * u, Y = (v) => b.y + b.h * v; const P = SHAPES.mouse.path;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5; P(ctx, b); const g = ctx.createRadialGradient(X(0.38), Y(0.3), 4, X(0.5), Y(0.5), b.h * 0.62); g.addColorStop(0, '#474b60'); g.addColorStop(0.55, '#262938'); g.addColorStop(1, '#0f1018'); ctx.fillStyle = g; ctx.fill(); ctx.restore();
      ctx.save(); P(ctx, b); ctx.clip(); ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(X(0.5), Y(0)); ctx.lineTo(X(0.5), Y(0.42)); ctx.moveTo(X(0), Y(0.47)); ctx.quadraticCurveTo(X(0.5), Y(0.38), X(1), Y(0.47)); ctx.stroke();
      for (const y of [0.36, 0.49]) { ctx.fillStyle = '#12131b'; ctx.beginPath(); ctx.roundRect(X(0.04), Y(y), b.w * 0.1, b.h * 0.11, 3); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 0.7; ctx.stroke(); }
      ctx.restore(); P(ctx, b); ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#07080c'; ctx.beginPath(); ctx.roundRect(X(0.42), Y(0.1), b.w * 0.16, b.h * 0.2, b.w * 0.08); ctx.fill();
    },
    glow: (ctx, b, env) => { SHAPES.mouse.path(ctx, b); ctx.clip(); for (let i = 0; i <= 6; i++) { const u = i / 6; blob(ctx, b.x + b.w * (0.12 + u * 0.76), b.y + b.h * (0.66 + 0.14 * Math.sin(u * Math.PI)), b.w * 0.3, env.along(u), 0.4); } blob(ctx, b.x + b.w / 2, b.y + b.h * 0.2, b.w * 0.25, env.along(0), 0.6); },
    lit: (ctx, b, env) => {
      const X = (u) => b.x + b.w * u, Y = (v) => b.y + b.h * v;
      ctx.fillStyle = '#23252f'; ctx.beginPath(); ctx.roundRect(X(0.45), Y(0.12), b.w * 0.1, b.h * 0.16, 3); ctx.fill(); ctx.fillStyle = rgba(lamp(env.along(0)), 1); for (let i = 0; i < 5; i++) ctx.fillRect(X(0.45), Y(0.135 + i * 0.03), b.w * 0.1, 1);
      ctx.lineCap = 'round'; ctx.lineWidth = 3.2; ctx.strokeStyle = hglow(ctx, X(0.16), X(0.84), env, 1, 0.35); ctx.beginPath(); ctx.moveTo(X(0.16), Y(0.68)); ctx.quadraticCurveTo(X(0.5), Y(0.98), X(0.84), Y(0.68)); ctx.stroke();
      logo(ctx, env.dev, X(0.5), Y(0.66), b.w * 0.24, rgba(lamp(env.along(0.5)), 1));
    },
  },
  mousepad: {
    aspect: 2.1, pad: 16,
    under: (ctx, b, env) => { for (let i = 0; i < env.n; i++) { const p = env.dev.leds[i]; blob(ctx, b.x + p.x * b.w, b.y + p.y * b.h, 24, env.col(i), 0.6); } },
    base: (ctx, b) => { shell(ctx, b, 10, '#1d1f2b', '#12131c'); ctx.save(); rrect(ctx, b, 10); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,.022)'; for (let y = b.y; y < b.y + b.h; y += 3) for (let x = b.x + ((y | 0) % 2) * 1.5; x < b.x + b.w; x += 3) ctx.fillRect(x, y, 1.4, 1.4); ctx.restore(); },
    lit: (ctx, b, env) => { ctx.lineWidth = 2.4; const g = env.n > 2 && ctx.createConicGradient ? ctx.createConicGradient(0, b.x + b.w / 2, b.y + b.h / 2) : null; if (g) { const a = env.dev.leds.map((p, i) => [((Math.atan2((p.y - 0.5) * b.h, (p.x - 0.5) * b.w) + TAU) % TAU) / TAU, i]).sort((x, y) => x[0] - y[0]); for (const [u, i] of a) g.addColorStop(u, rgba(lamp(env.col(i)), 1)); const w = rgba(lamp(mix(env.col(a[0][1]), env.col(a[a.length - 1][1]), 0.5)), 1); g.addColorStop(0, w); g.addColorStop(1, w); } ctx.strokeStyle = g || rgba(lamp(env.avg), 1); rrect(ctx, inset(b, 1.2), 9); ctx.stroke(); logo(ctx, env.dev, b.x + b.w - 20, b.y + b.h - 18, 16, 'rgba(255,255,255,.35)'); },
  },
  headset: {
    aspect: 1.15, pad: 12,
    base: (ctx, b) => {
      const X = (u) => b.x + b.w * u, Y = (v) => b.y + b.h * v; ctx.lineCap = 'round';
      for (const [w, c] of [[0.085, '#0d0e15'], [0.07, '#303447'], [0.03, '#474c63']]) { ctx.strokeStyle = c; ctx.lineWidth = b.w * w; ctx.beginPath(); ctx.moveTo(X(0.17), Y(0.6)); ctx.bezierCurveTo(X(0.08), Y(-0.1), X(0.92), Y(-0.1), X(0.83), Y(0.6)); ctx.stroke(); }
      ctx.strokeStyle = '#232634'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(X(0.14), Y(0.84)); ctx.quadraticCurveTo(X(0.2), Y(1), X(0.42), Y(0.97)); ctx.stroke(); ctx.fillStyle = '#0b0c12'; ctx.beginPath(); ctx.ellipse(X(0.44), Y(0.965), 7, 4, 0, 0, TAU); ctx.fill();
      for (const s of [0, 1]) { const cx = X(s ? 0.84 : 0.16); ctx.fillStyle = '#0a0b11'; ctx.beginPath(); ctx.ellipse(cx + (s ? -1 : 1) * b.w * 0.07, Y(0.68), b.w * 0.09, b.h * 0.24, 0, 0, TAU); ctx.fill(); ctx.fillStyle = vgrad(ctx, Y(0.44), Y(0.92), '#454a61', '#151722'); ctx.beginPath(); ctx.ellipse(cx, Y(0.68), b.w * 0.115, b.h * 0.23, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.15)'; ctx.lineWidth = 1; ctx.stroke(); }
    },
    glow: (ctx, b, env) => { for (const s of [0, 1]) blob(ctx, b.x + b.w * (s ? 0.84 : 0.16), b.y + b.h * 0.68, b.w * 0.26, env.along(s), 0.65); },
    lit: (ctx, b, env) => { for (const s of [0, 1]) { const c = rgba(lamp(env.along(s)), 1), cx = b.x + b.w * (s ? 0.84 : 0.16), cy = b.y + b.h * 0.68; ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, cy, b.w * 0.08, b.h * 0.165, 0, 0, TAU); ctx.stroke(); if (!logo(ctx, env.dev, cx, cy, b.w * 0.1, c)) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx, cy, 3, 0, TAU); ctx.fill(); } } },
  },
  microphone: {
    aspect: 0.52, pad: 8,
    cap: (b) => ({ x: b.x + b.w * 0.18, y: b.y, w: b.w * 0.64, h: b.h * 0.7 }),
    under: (ctx, b, env) => { blob(ctx, b.x + b.w / 2, b.y + b.h * 0.18, b.w * 0.9, env.along(0), 0.5); blob(ctx, b.x + b.w / 2, b.y + b.h * 0.52, b.w * 0.9, env.along(1), 0.5); },
    base: (ctx, b) => {
      const c = SHAPES.microphone.cap(b), cx = b.x + b.w / 2;
      ctx.fillStyle = vgrad(ctx, b.y + b.h * 0.92, b.y + b.h, '#3a3e52', '#101119'); ctx.beginPath(); ctx.ellipse(cx, b.y + b.h * 0.95, b.w * 0.44, b.h * 0.05, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.15)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#232635'; ctx.fillRect(cx - b.w * 0.045, b.y + b.h * 0.72, b.w * 0.09, b.h * 0.22);
      ctx.strokeStyle = '#2c3043'; ctx.lineWidth = b.w * 0.06; ctx.beginPath(); ctx.arc(cx, b.y + b.h * 0.4, b.w * 0.42, 0.05, Math.PI - 0.05); ctx.stroke();
      shell(ctx, c, c.w * 0.42, '#1a1c27', '#0c0d13');
    },
    glow: (ctx, b, env) => { const c = SHAPES.microphone.cap(b); rrect(ctx, inset(c, 2), c.w * 0.4); ctx.clip(); const g = ctx.createLinearGradient(0, c.y, 0, c.y + c.h); for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, rgba(env.along(i / 8), 0.95)); ctx.fillStyle = g; ctx.fillRect(c.x, c.y, c.w, c.h); },
    top: (ctx, b) => { // Metallgitter + Mittelring
      const c = SHAPES.microphone.cap(b); ctx.save(); rrect(ctx, inset(c, 1), c.w * 0.41); ctx.clip(); ctx.strokeStyle = 'rgba(9,10,15,.86)'; ctx.lineWidth = 1.15; ctx.beginPath(); for (let d = -c.h; d < c.w + c.h; d += 4) { ctx.moveTo(c.x + d, c.y); ctx.lineTo(c.x + d + c.h, c.y + c.h); ctx.moveTo(c.x + d, c.y); ctx.lineTo(c.x + d - c.h, c.y + c.h); } ctx.stroke();
      const g = ctx.createLinearGradient(c.x, 0, c.x + c.w, 0); g.addColorStop(0, 'rgba(0,0,0,.72)'); g.addColorStop(0.32, 'rgba(255,255,255,.10)'); g.addColorStop(0.6, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.78)'); ctx.fillStyle = g; ctx.fillRect(c.x, c.y, c.w, c.h);
      ctx.fillStyle = vgrad(ctx, c.y + c.h * 0.46, c.y + c.h * 0.58, '#40445a', '#171924'); ctx.fillRect(c.x, c.y + c.h * 0.46, c.w, c.h * 0.12); ctx.restore();
    },
    lit: (ctx, b, env) => { const c = SHAPES.microphone.cap(b); logo(ctx, env.dev, b.x + b.w / 2, c.y + c.h * 0.52, c.h * 0.1, 'rgba(255,255,255,.75)'); },
  },
  monitor: {
    aspect: 1.5, pad: 14,
    under: (ctx, b, env) => { for (let i = 0; i <= 4; i++) blob(ctx, b.x + b.w * (i / 4), b.y + b.h * 0.38, b.h * 0.6, env.along(i / 4), 0.4); },
    base: (ctx, b) => {
      const cx = b.x + b.w / 2; ctx.fillStyle = vgrad(ctx, b.y + b.h * 0.7, b.y + b.h, '#353950', '#14161f'); ctx.fillRect(cx - b.w * 0.045, b.y + b.h * 0.75, b.w * 0.09, b.h * 0.2);
      ctx.beginPath(); ctx.moveTo(cx - b.w * 0.24, b.y + b.h); ctx.lineTo(cx - b.w * 0.07, b.y + b.h * 0.92); ctx.lineTo(cx + b.w * 0.07, b.y + b.h * 0.92); ctx.lineTo(cx + b.w * 0.24, b.y + b.h); ctx.closePath(); ctx.fill();
      const s = { x: b.x, y: b.y, w: b.w, h: b.h * 0.82 }; shell(ctx, s, 5, '#1f212d', '#0c0d13'); ctx.fillStyle = '#050609'; ctx.fillRect(s.x + 4, s.y + 4, s.w - 8, s.h - 12);
    },
    glow: (ctx, b, env) => { const s = { x: b.x + 4, y: b.y + 4, w: b.w - 8, h: b.h * 0.82 - 12 }; ctx.fillStyle = hglow(ctx, s.x, s.x + s.w, env, 0.42); ctx.fillRect(s.x, s.y, s.w, s.h); blob(ctx, b.x + b.w / 2, b.y + b.h, b.w * 0.3, env.along(0.5), 0.55); },
    top: (ctx, b) => { const s = { x: b.x + 4, y: b.y + 4, w: b.w - 8, h: b.h * 0.82 - 12 }; ctx.fillStyle = 'rgba(255,255,255,.045)'; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + s.w * 0.55, s.y); ctx.lineTo(s.x + s.w * 0.25, s.y + s.h); ctx.lineTo(s.x, s.y + s.h); ctx.closePath(); ctx.fill(); },
    lit: (ctx, b, env) => { logo(ctx, env.dev, b.x + b.w / 2, b.y + b.h * 0.39, b.h * 0.26, rgba(lamp(env.along(0.5), 0.5), 0.95)); },
  },
  fan(dev) {
    const N = Math.max(1, Math.round(dev.aspect || 1)); const by = Array.from({ length: N }, () => []); const flat = dev.leds.every((p) => Math.abs(p.y - dev.leds[0].y) < 1e-6);
    dev.leds.forEach((p, i) => { const f = flat ? Math.floor((i / dev.leds.length) * N) : Math.min(N - 1, Math.floor(p.x * N)); by[f].push(i); });
    // Winkelbereich jeder LED auf dem Leuchtring
    const arcs = by.map((l) => { const a = l.map((i, k) => { const p = dev.leds[i]; return { i, a: flat ? (k / l.length) * TAU : Math.atan2(p.y - 0.5, p.x * N - Math.min(N - 1, Math.floor(p.x * N)) - 0.5) }; }).sort((x, y) => x.a - y.a); return a.map((e, k) => { const prev = a[(k - 1 + a.length) % a.length].a - (k ? 0 : TAU), next = a[(k + 1) % a.length].a + (k === a.length - 1 ? TAU : 0); return { i: e.i, s: (prev + e.a) / 2, e: (next + e.a) / 2 }; }); });
    const at = (b, f) => ({ cx: b.x + b.h * (f + 0.5), cy: b.y + b.h / 2, s: b.h * 0.97 });
    return {
      aspect: N, pad: 10,
      base: (ctx, b) => { for (let f = 0; f < N; f++) { const { cx, cy, s } = at(b, f); shell(ctx, { x: cx - s / 2, y: cy - s / 2, w: s, h: s }, s * 0.1, '#323649', '#141620'); for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.fillStyle = '#0d0e15'; ctx.beginPath(); ctx.arc(cx + x * s * 0.42, cy + y * s * 0.42, s * 0.055, 0, TAU); ctx.fill(); screw(ctx, cx + x * s * 0.42, cy + y * s * 0.42, s * 0.032); } ctx.fillStyle = '#040509'; ctx.beginPath(); ctx.arc(cx, cy, s * 0.47, 0, TAU); ctx.fill(); } },
      glow: (ctx, b, env) => { for (let f = 0; f < N; f++) { const { cx, cy, s } = at(b, f); for (const e of arcs[f]) { const a = (e.s + e.e) / 2; blob(ctx, cx + Math.cos(a) * s * 0.4, cy + Math.sin(a) * s * 0.4, s * 0.3, env.col(e.i), Math.min(0.6, 4 / arcs[f].length)); } } },
      move: (ctx, b, env) => { for (let f = 0; f < N; f++) { const { cx, cy, s } = at(b, f); const c = arcs[f].length ? env.col(arcs[f][0].i) : [0, 0, 0]; blades(ctx, cx, cy, s * 0.39, env.t * 2.2 + f, 9, 'rgba(24,26,38,.95)', rgba(mix([42, 45, 62], c, 0.28), 0.86)); ctx.fillStyle = vgrad(ctx, cy - s * 0.1, cy + s * 0.1, '#3f4359', '#151722'); ctx.beginPath(); ctx.arc(cx, cy, s * 0.105, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 0.8; ctx.stroke(); logo(ctx, env.dev, cx, cy, s * 0.1, 'rgba(255,255,255,.7)'); } },
      lit: (ctx, b, env) => { for (let f = 0; f < N; f++) { const { cx, cy, s } = at(b, f); ctx.lineWidth = Math.max(2, s * 0.045); for (const e of arcs[f]) { ctx.strokeStyle = rgba(lamp(env.col(e.i)), 1); ctx.beginPath(); ctx.arc(cx, cy, s * 0.435, e.s - 0.01, e.e + 0.01); ctx.stroke(); } } },
    };
  },
  pump: {
    aspect: 1, pad: 14,
    base: (ctx, b) => { const cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = b.w / 2; ctx.lineCap = 'round'; for (const [d, w, c] of [[-0.22, 0.27, '#3d4156'], [-0.22, 0.22, '#1d1f2b'], [0.22, 0.27, '#3d4156'], [0.22, 0.22, '#1d1f2b']]) { ctx.strokeStyle = c; ctx.lineWidth = R * w; ctx.beginPath(); ctx.moveTo(cx + R * 0.7, cy + R * d); ctx.bezierCurveTo(cx + R * 1.4, cy + R * d, cx + R * 1.7, cy + R * (d - 0.5), cx + R * 2.3, cy + R * (d - 0.7)); ctx.stroke(); } ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 14; ctx.fillStyle = vgrad(ctx, b.y, b.y + b.h, '#434860', '#12141d'); ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill(); ctx.restore(); ctx.fillStyle = '#05060a'; ctx.beginPath(); ctx.arc(cx, cy, R * 0.9, 0, TAU); ctx.fill(); },
    glow: (ctx, b, env) => { for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU - Math.PI / 2; blob(ctx, b.x + b.w / 2 + Math.cos(a) * b.w * 0.42, b.y + b.h / 2 + Math.sin(a) * b.w * 0.42, b.w * 0.17, env.along(i / 23), 0.4); } },
    lit: (ctx, b, env) => { const cx = b.x + b.w / 2, cy = b.y + b.h / 2, n = Math.max(24, env.n); ctx.lineWidth = b.w * 0.045; for (let i = 0; i < n; i++) { const a = (i / n) * TAU - Math.PI / 2; ctx.strokeStyle = rgba(lamp(env.along(i / (n - 1))), 1); ctx.beginPath(); ctx.arc(cx, cy, b.w * 0.42, a - 0.01, a + TAU / n + 0.01); ctx.stroke(); } ctx.fillStyle = vgrad(ctx, cy - b.w * 0.34, cy + b.w * 0.34, '#1c1f2d', '#08090e'); ctx.beginPath(); ctx.arc(cx, cy, b.w * 0.35, 0, TAU); ctx.fill(); logo(ctx, env.dev, cx, cy, b.w * 0.34, 'rgba(255,255,255,.88)'); },
  },
  ram: {
    aspect: 3.1, pad: 14,
    bar: (b) => ({ x: b.x + b.w * 0.015, y: b.y, w: b.w * 0.97, h: b.h * 0.26 }),
    under: (ctx, b, env) => { for (let i = 0; i <= 8; i++) blob(ctx, b.x + b.w * (i / 8), b.y + b.h * 0.08, b.h * 0.55, env.along(i / 8), 0.45); },
    base: (ctx, b) => {
      const X = (u) => b.x + b.w * u, Y = (v) => b.y + b.h * v; ctx.fillStyle = '#0c1712'; ctx.fillRect(X(0.01), Y(0.7), b.w * 0.98, b.h * 0.29); // Platine
      ctx.fillStyle = vgrad(ctx, Y(0.88), Y(0.99), '#f0cf73', '#a87a26'); for (let x = X(0.03); x < X(0.97); x += 3) if (x < X(0.53) || x > X(0.56)) ctx.fillRect(x, Y(0.88), 1.8, b.h * 0.11);
      ctx.clearRect(X(0.532), Y(0.93), b.w * 0.022, b.h * 0.08);
      const h = { x: b.x, y: Y(0.2), w: b.w, h: b.h * 0.64 }; ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 8; ctx.fillStyle = vgrad(ctx, h.y, h.y + h.h, '#50556d', '#2a2d3d', '#1b1d29'); ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(h.x + h.w, h.y); ctx.lineTo(h.x + h.w, h.y + h.h * 0.82); ctx.lineTo(X(0.94), h.y + h.h); ctx.lineTo(X(0.06), h.y + h.h); ctx.lineTo(h.x, h.y + h.h * 0.82); ctx.closePath(); ctx.fill(); ctx.restore(); ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.lineWidth = 1.2; for (let i = 0; i < 9; i++) for (const s of [0, 1]) { const x = s ? X(0.95 - i * 0.027) : X(0.05 + i * 0.027), d = (s ? -1 : 1) * b.w * 0.035; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.moveTo(x, Y(0.36)); ctx.lineTo(x + d, Y(0.74)); ctx.stroke(); }
    },
    lit: (ctx, b, env) => { const r = SHAPES.ram.bar(b); ctx.fillStyle = hglow(ctx, r.x, r.x + r.w, env, 1, 0.3); ctx.beginPath(); ctx.moveTo(r.x + r.w * 0.03, r.y); ctx.lineTo(r.x + r.w * 0.97, r.y); ctx.lineTo(r.x + r.w, r.y + r.h); ctx.lineTo(r.x, r.y + r.h); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(r.x + r.w * 0.04, r.y + 1.5, r.w * 0.92, 1.5); const y = b.y + b.h * 0.54; if (!logo(ctx, env.dev, b.x + b.w / 2, y, b.h * 0.3, 'rgba(255,255,255,.8)')) { ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.font = `700 ${b.h * 0.2}px "Segoe UI", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('RGB', b.x + b.w / 2, y); } },
  },
  gpu: {
    aspect: 2.35, pad: 12,
    fans: [0.225, 0.52, 0.815], body: (b) => ({ x: b.x + b.w * 0.035, y: b.y, w: b.w * 0.965, h: b.h * 0.88 }),
    under: (ctx, b, env) => { for (let i = 0; i <= 6; i++) blob(ctx, b.x + b.w * (i / 6), b.y + b.h * 0.1, b.h * 0.5, env.along(i / 6), 0.35); },
    base: (ctx, b) => {
      const r = SHAPES.gpu.body(b), X = (u) => r.x + r.w * u, Y = (v) => r.y + r.h * v;
      ctx.fillStyle = vgrad(ctx, Y(0.98), b.y + b.h, '#0c1712', '#0c1712'); ctx.fillRect(X(0.13), Y(0.96), r.w * 0.4, b.h * 0.12); ctx.fillStyle = vgrad(ctx, Y(1.05), b.y + b.h, '#f0cf73', '#a87a26'); for (let x = X(0.14); x < X(0.52); x += 3) if (Math.abs(x - X(0.2)) > 3) ctx.fillRect(x, Y(1.04), 1.8, b.h * 0.075);
      ctx.fillStyle = vgrad(ctx, b.y, b.y + b.h, '#c3c7d6', '#7c8194'); ctx.fillRect(b.x, b.y - 2, b.w * 0.022, b.h * 0.99); ctx.fillRect(b.x - 4, b.y - 2, b.w * 0.03, 3); // Slotblech
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4; ctx.fillStyle = vgrad(ctx, r.y, r.y + r.h, '#474b61', '#262938', '#13151e'); ctx.beginPath(); ctx.moveTo(X(0), Y(0.04)); ctx.lineTo(X(0.03), Y(0)); ctx.lineTo(X(0.95), Y(0)); ctx.lineTo(X(1), Y(0.12)); ctx.lineTo(X(1), Y(0.9)); ctx.lineTo(X(0.96), Y(1)); ctx.lineTo(X(0.03), Y(1)); ctx.lineTo(X(0), Y(0.95)); ctx.closePath(); ctx.fill(); ctx.restore(); ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1; ctx.stroke();
      for (const [u, w] of [[0.372, 1], [0.667, 1]]) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.moveTo(X(u - 0.05 * w), Y(0)); ctx.lineTo(X(u + 0.05), Y(0)); ctx.lineTo(X(u + 0.012), Y(0.3)); ctx.lineTo(X(u - 0.012), Y(0.3)); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(X(u - 0.05), Y(1)); ctx.lineTo(X(u + 0.05), Y(1)); ctx.lineTo(X(u + 0.012), Y(0.7)); ctx.lineTo(X(u - 0.012), Y(0.7)); ctx.closePath(); ctx.fill(); }
      for (const f of SHAPES.gpu.fans) { const cx = b.x + b.w * f, cy = Y(0.5), R = r.h * 0.42; ctx.fillStyle = '#05060a'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R - 1, 0, TAU); ctx.clip(); ctx.fillStyle = 'rgba(160,166,190,.16)'; for (let x = cx - R; x < cx + R; x += 2.6) ctx.fillRect(x, cy - R, 0.9, R * 2); ctx.restore(); }
      for (const [u, v] of [[0.025, 0.08], [0.965, 0.18], [0.025, 0.92], [0.955, 0.92]]) screw(ctx, X(u), Y(v), 2);
    },
    glow: (ctx, b, env) => { const r = SHAPES.gpu.body(b); rrect(ctx, r, 4); ctx.clip(); [0.372, 0.667].forEach((u) => { const c = env.along(u); blob(ctx, r.x + r.w * u, r.y + r.h * 0.12, r.h * 0.42, c, 0.6); blob(ctx, r.x + r.w * u, r.y + r.h * 0.88, r.h * 0.42, c, 0.6); }); },
    move: (ctx, b, env) => { const r = SHAPES.gpu.body(b); SHAPES.gpu.fans.forEach((f, i) => { const cx = b.x + b.w * f, cy = r.y + r.h * 0.5, R = r.h * 0.405; blades(ctx, cx, cy, R, (i === 1 ? -1 : 1) * env.t * 1.4 + i, 11, 'rgba(26,28,40,.97)', 'rgba(56,60,80,.93)'); ctx.fillStyle = vgrad(ctx, cy - R * 0.3, cy + R * 0.3, '#474b62', '#171924'); ctx.beginPath(); ctx.arc(cx, cy, R * 0.29, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 0.8; ctx.stroke(); logo(ctx, env.dev, cx, cy, R * 0.36, 'rgba(255,255,255,.72)'); }); },
    lit: (ctx, b, env) => {
      const r = SHAPES.gpu.body(b), X = (u) => r.x + r.w * u, Y = (v) => r.y + r.h * v; ctx.lineCap = 'round'; ctx.lineWidth = 2.6;
      for (const u of [0.372, 0.667]) { ctx.strokeStyle = rgba(lamp(env.along(u)), 1); for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(X(u + s * 0.038), Y(0.05)); ctx.lineTo(X(u + s * 0.01), Y(0.24)); ctx.moveTo(X(u + s * 0.038), Y(0.95)); ctx.lineTo(X(u + s * 0.01), Y(0.76)); ctx.stroke(); } }
      ctx.fillStyle = hglow(ctx, X(0.03), X(0.95), env, 1, 0.3); ctx.fillRect(X(0.03), r.y - 1.6, r.w * 0.92, 2.6);
    },
  },
  board: {
    aspect: 0.82, pad: 8,
    base: (ctx, b) => {
      const X = (u) => b.x + b.w * u, Y = (v) => b.y + b.h * v; const box = (x, y, w, hh, c0, c1, rad = 2) => { ctx.fillStyle = vgrad(ctx, Y(y), Y(y + hh), c0, c1); ctx.beginPath(); ctx.roundRect(X(x), Y(y), b.w * w, b.h * hh, rad); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 0.8; ctx.stroke(); };
      shell(ctx, b, 3, '#1a1d28', '#0d0f16'); ctx.strokeStyle = 'rgba(130,140,180,.10)'; ctx.lineWidth = 0.6; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(X(0.3 + i * 0.025), Y(0.44)); ctx.lineTo(X(0.3 + i * 0.025), Y(0.5 + i * 0.012)); ctx.lineTo(X(0.7 + i * 0.02), Y(0.66 + i * 0.012)); ctx.stroke(); }
      box(0.02, 0.03, 0.17, 0.4, '#454a60', '#1d202d', 3); box(0.24, 0.03, 0.36, 0.08, '#454a60', '#232634'); box(0.28, 0.16, 0.27, 0.23, '#6a6f86', '#3a3e50'); box(0.32, 0.195, 0.19, 0.16, '#b9bdca', '#8c91a3'); // I/O-Blende, Spannungswandler, Sockel
      for (let i = 0; i < 4; i++) box(0.68 + i * 0.06, 0.06, 0.03, 0.4, i % 2 ? '#3a3e50' : '#23252f', '#12131a', 1);
      for (const y of [0.52, 0.68, 0.84]) box(0.06, y, 0.58, 0.032, '#5b6078', '#2c2f3e', 1); box(0.1, 0.585, 0.44, 0.055, '#343849', '#1c1e2a'); box(0.7, 0.62, 0.24, 0.2, '#454a60', '#1b1d29', 3);
      for (const [x, y] of [[0.03, 0.97], [0.97, 0.97], [0.97, 0.02], [0.63, 0.48]]) screw(ctx, X(x), Y(y), 1.8);
    },
    glow: (ctx, b, env) => { blob(ctx, b.x + b.w * 0.1, b.y + b.h * 0.22, b.w * 0.34, env.along(0), 0.6); blob(ctx, b.x + b.w * 0.82, b.y + b.h * 0.72, b.w * 0.32, env.along(1), 0.6); },
    lit: (ctx, b, env) => { const X = (u) => b.x + b.w * u, Y = (v) => b.y + b.h * v; const c = rgba(lamp(env.along(0)), 1); if (!logo(ctx, env.dev, X(0.105), Y(0.2), b.w * 0.13, c)) { ctx.fillStyle = c; ctx.fillRect(X(0.09), Y(0.08), 2.5, b.h * 0.3); } ctx.strokeStyle = rgba(lamp(env.along(1)), 1); ctx.lineWidth = 2; for (const d of [0, 0.05, 0.1]) { ctx.beginPath(); ctx.moveTo(X(0.74), Y(0.7 + d)); ctx.lineTo(X(0.9), Y(0.65 + d)); ctx.stroke(); } },
  },
  strip: {
    aspect: 9, pad: 16,
    under: (ctx, b, env) => { const m = Math.min(24, Math.max(2, env.n)); for (let i = 0; i < m; i++) blob(ctx, b.x + (b.w * (i + 0.5)) / m, b.y + b.h / 2, Math.max(22, (b.w / m) * 1.6), env.along((i + 0.5) / m), 0.5); },
    base: (ctx, b) => { const r = { x: b.x, y: b.y + b.h * 0.14, w: b.w, h: b.h * 0.72 }; shell(ctx, r, 3, '#f1f2f6', '#c9ccd8'); ctx.fillStyle = '#c08a3a'; for (let x = r.x + 5; x < r.x + r.w - 4; x += b.w / 12) { ctx.fillRect(x, r.y + 2, 3, 2.4); ctx.fillRect(x, r.y + r.h - 4.4, 3, 2.4); } },
    lit: (ctx, b, env) => { const m = Math.min(60, Math.max(1, env.n)), s = Math.min(b.h * 0.46, (b.w / m) * 0.78); for (let i = 0; i < m; i++) { const x = b.x + (b.w * (i + 0.5)) / m, y = b.y + b.h / 2, c = env.along(m > 1 ? i / (m - 1) : 0); ctx.fillStyle = '#3b3e4c'; ctx.fillRect(x - s / 2, y - s / 2, s, s); ctx.fillStyle = rgba(lamp(c, 0.45), 1); ctx.beginPath(); ctx.arc(x, y, s * 0.42, 0, TAU); ctx.fill(); } },
  },
  bulb: {
    aspect: 0.66, pad: 12,
    under: (ctx, b, env) => blob(ctx, b.x + b.w / 2, b.y + b.h * 0.36, b.h * 0.85, env.avg, 0.75),
    base: (ctx, b) => { const cx = b.x + b.w / 2; ctx.fillStyle = vgrad(ctx, b.y + b.h * 0.74, b.y + b.h, '#c9ccd8', '#70748a'); for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.roundRect(cx - b.w * (0.2 - i * 0.012), b.y + b.h * (0.76 + i * 0.052), b.w * (0.4 - i * 0.024), b.h * 0.042, 2); ctx.fill(); } ctx.fillStyle = '#22242f'; ctx.beginPath(); ctx.arc(cx, b.y + b.h * 0.965, b.w * 0.09, 0, TAU); ctx.fill(); },
    lit: (ctx, b, env) => { const cx = b.x + b.w / 2, cy = b.y + b.h * 0.36, R = b.w * 0.5; const g = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.25, 2, cx, cy, R * 1.25); g.addColorStop(0, rgba(lamp(env.avg, 0.75), 1)); g.addColorStop(1, rgba(lamp(env.avg, 0.1), 0.95)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI * 0.75, Math.PI * 0.25); ctx.quadraticCurveTo(cx + R * 0.42, cy + R * 0.95, cx + R * 0.4, b.y + b.h * 0.75); ctx.lineTo(cx - R * 0.4, b.y + b.h * 0.75); ctx.quadraticCurveTo(cx - R * 0.42, cy + R * 0.95, cx + Math.cos(Math.PI * 0.75) * R, cy + Math.sin(Math.PI * 0.75) * R); ctx.fill(); },
  },
  panels(dev) {
    return {
      aspect: dev.aspect || 1.6, pad: 16,
      lit: (ctx, b, env) => {
        const a = inset(b, 14), r = Math.max(6, Math.sqrt((a.w * a.h) / Math.max(1, env.n)) * 0.46);
        env.dev.leds.forEach((q, i) => { const c = env.col(i), x = a.x + q.x * a.w, y = a.y + q.y * a.h; ctx.globalCompositeOperation = 'lighter'; blob(ctx, x, y, r * 2, c, 0.45); ctx.globalCompositeOperation = 'source-over'; ctx.beginPath(); for (let k = 0; k < 6; k++) { const w = (Math.PI / 3) * k + Math.PI / 6; ctx[k ? 'lineTo' : 'moveTo'](x + Math.cos(w) * r, y + Math.sin(w) * r); } ctx.closePath(); const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(lamp(c, 0.45), 1)); g.addColorStop(1, rgba(lamp(c, 0.05), 1)); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.stroke(); });
      },
    };
  },
  matrix(dev) { return { ...SHAPES.generic(dev), aspect: dev.aspect || 2 }; },
  generic(dev) {
    const pts = (b, env) => { const a = inset(b, Math.min(b.w, b.h) * 0.12); return env.dev.leds.map((p) => [a.x + p.x * a.w, a.y + p.y * a.h, Math.sqrt((a.w * a.h) / Math.max(1, env.n))]); };
    return {
      aspect: dev.aspect || 1.6, pad: 18, base: (ctx, b) => shell(ctx, b, 10),
      glow: (ctx, b, env) => { rrect(ctx, b, 10); ctx.clip(); pts(b, env).forEach(([x, y, s], i) => blob(ctx, x, y, Math.max(10, s * 1.2), env.col(i), 0.5)); },
      lit: (ctx, b, env) => { pts(b, env).forEach(([x, y, s], i) => { ctx.fillStyle = rgba(lamp(env.col(i)), 1); ctx.beginPath(); ctx.arc(x, y, Math.max(1.6, Math.min(5, s * 0.22)), 0, TAU); ctx.fill(); }); },
    };
  },
};

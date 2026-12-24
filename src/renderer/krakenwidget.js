'use strict';
/* global h, esc, icon, api, toast, modal, colorSwatch, toggle */
/**
 * Kraken-Systemanzeige – frei gestaltbare Widgets.
 * Ein Layout besteht aus Hintergrund + Elementen (Text mit Platzhaltern, Ringe, Balken, Formen, Bilder).
 * Alle Maße beziehen sich auf ein 320×320-Display und werden für 240/640 px skaliert.
 */
const KrakenWidget = {
  SIZE: 320,
  SOURCES: {
    cpu: { label: 'CPU-Temperatur', min: 20, max: 95, unit: '°' },
    gpu: { label: 'GPU-Temperatur', min: 20, max: 90, unit: '°' },
    liquid: { label: 'Wassertemperatur', min: 20, max: 50, unit: '°', dec: 1 },
    cpuLoad: { label: 'CPU-Auslastung', min: 0, max: 100, unit: '%' },
    gpuLoad: { label: 'GPU-Auslastung', min: 0, max: 100, unit: '%' },
    pump: { label: 'Pumpe (U/min)', min: 0, max: 3500, unit: '' },
    fan: { label: 'Kraken-Lüfter (U/min)', min: 0, max: 2500, unit: '' },
  },
  FONTS: ['Segoe UI', 'Segoe UI Variable Display', 'Bahnschrift', 'Arial', 'Arial Black', 'Impact', 'Consolas', 'Cascadia Code', 'Courier New', 'Georgia', 'Trebuchet MS', 'Verdana', 'Tahoma', 'Lucida Console', 'Comic Sans MS'],
  TYPES: {
    text: 'Text / Wert', arc: 'Ring / Tacho', bar: 'Balken', rect: 'Rechteck', circle: 'Kreis', line: 'Linie', image: 'Bild',
  },
  userFonts: [],
  _img: new Map(),

  // ---------- Werte ----------
  fmt(key, v, unit = true) {
    const m = this.SOURCES[key]; if (!m) return '';
    if (v === null || v === undefined || Number.isNaN(v)) return '–';
    const n = m.dec ? Number(v).toFixed(m.dec) : String(Math.round(v));
    return unit ? n + m.unit : n;
  },
  /** {cpu} → „61°“, {cpu#} → „61“, {time}, {date}, {weekday} */
  fill(text, st) {
    const d = new Date();
    return String(text || '').replace(/\{(\w+)(#?)\}/g, (all, k, raw) => {
      if (k === 'time') return st.time || d.toTimeString().slice(0, 5);
      if (k === 'seconds') return d.toTimeString().slice(0, 8);
      if (k === 'date') return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
      if (k === 'weekday') return d.toLocaleDateString('de-DE', { weekday: 'short' }).toUpperCase();
      if (this.SOURCES[k]) return this.fmt(k, st[k], !raw);
      return all;
    });
  },
  frac(key, st) { const m = this.SOURCES[key], v = st[key]; if (!m || v === null || v === undefined) return null; return Math.max(0, Math.min(1, (v - m.min) / (m.max - m.min))); },
  tempColor(t) { // grün → gelb → rot
    const c = [[52, 211, 153], [251, 191, 36], [248, 81, 73]];
    const x = Math.max(0, Math.min(1, t)) * 2, i = Math.min(1, Math.floor(x)), f = x - i;
    return `rgb(${c[i].map((v, k) => Math.round(v + (c[i + 1][k] - v) * f)).join(',')})`;
  },
  colorOf(el, st) {
    if (el.colorMode === 'temp' && el.source) { const t = this.frac(el.source, st); if (t !== null) return this.tempColor(t); }
    return el.color || '#ffffff';
  },
  font(el) { return `${el.italic ? 'italic ' : ''}${el.weight || 600} ${el.size || 20}px "${(el.font || 'Segoe UI').replace(/"/g, '')}", "Segoe UI", sans-serif`; },

  // ---------- Zeichnen ----------
  /** Lädt eigene Schriften und Bilder des Layouts (vor dem ersten Zeichnen abwarten) */
  async ready(layout) {
    await this.loadFonts();
    const srcs = [layout && layout.bg && layout.bg.image, ...((layout && layout.elements) || []).filter((e) => e.type === 'image').map((e) => e.src)].filter(Boolean);
    await Promise.all(srcs.map((s) => this.image(s, true)));
    const fams = new Set(((layout && layout.elements) || []).filter((e) => e.type === 'text').map((e) => this.font(e)));
    await Promise.all([...fams].map((f) => document.fonts.load(f).catch(() => {})));
  },
  image(src, wait) {
    let im = this._img.get(src);
    if (!im) { im = new Image(); im.src = src; this._img.set(src, im); }
    if (!wait) return im.complete && im.naturalWidth ? im : null;
    return im.complete ? Promise.resolve(im) : new Promise((r) => { im.onload = () => r(im); im.onerror = () => r(null); });
  },
  async loadFonts(force) {
    if (this._fontsLoaded && !force) return;
    this._fontsLoaded = true;
    const list = await api('kraken:fonts').catch(() => []);
    this.userFonts = [];
    for (const f of list) {
      try {
        const bin = atob(f.data); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const ff = new FontFace(f.name, u.buffer); await ff.load(); document.fonts.add(ff); this.userFonts.push(f.name);
      } catch {}
    }
  },
  /**
   * Zeichnet ein Layout. boxes (optional) bekommt die Umrisse der Elemente – für Auswahl/Ziehen im Editor.
   */
  draw(ctx, R, st, layout, rotation = 0, boxes) {
    const s = R / this.SIZE;
    ctx.save();
    ctx.translate(R / 2, R / 2); ctx.rotate((rotation * Math.PI) / 2); ctx.translate(-R / 2, -R / 2);
    ctx.scale(s, s);
    this.drawBg(ctx, layout.bg || {});
    for (const el of layout.elements || []) {
      if (el.hidden) continue;
      ctx.save();
      ctx.globalAlpha = el.opacity === undefined ? 1 : el.opacity;
      ctx.translate(el.x, el.y); if (el.rot) ctx.rotate((el.rot * Math.PI) / 180);
      const col = this.colorOf(el, st);
      if (el.glow) { ctx.shadowBlur = el.glow; ctx.shadowColor = col; }
      const box = this['_' + el.type] ? this['_' + el.type](ctx, el, st, col) : null;
      ctx.restore();
      if (boxes && box) boxes.push({ el, x0: el.x + box[0], y0: el.y + box[1], x1: el.x + box[2], y1: el.y + box[3] });
    }
    ctx.restore();
  },
  drawBg(ctx, bg) {
    const S = this.SIZE;
    if (bg.type === 'solid') ctx.fillStyle = bg.c1 || '#000';
    else if (bg.type === 'linear') { const g = ctx.createLinearGradient(0, 0, S * Math.cos(((bg.angle || 90) * Math.PI) / 180) || 0, S * Math.sin(((bg.angle || 90) * Math.PI) / 180)); g.addColorStop(0, bg.c1 || '#1e1b4b'); g.addColorStop(1, bg.c2 || '#000'); ctx.fillStyle = g; }
    else { const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); g.addColorStop(0, bg.c1 || '#15172a'); g.addColorStop(1, bg.c2 || '#05060c'); ctx.fillStyle = g; }
    ctx.fillRect(0, 0, S, S);
    if (bg.image) { const im = this.image(bg.image); if (im) { ctx.globalAlpha = bg.imageOpacity ?? 1; ctx.drawImage(im, 0, 0, S, S); ctx.globalAlpha = 1; } }
  },
  _text(ctx, el, st, col) {
    const txt = this.fill(el.text, st);
    ctx.font = this.font(el); ctx.fillStyle = col; ctx.textBaseline = 'middle';
    ctx.textAlign = el.align || 'center';
    if (el.spacing) try { ctx.letterSpacing = el.spacing + 'px'; } catch {}
    if (el.outline) { ctx.lineWidth = el.outline; ctx.strokeStyle = el.outlineColor || '#000'; ctx.strokeText(txt, 0, 0); }
    ctx.fillText(txt, 0, 0);
    const w = ctx.measureText(txt).width, hgt = (el.size || 20) * 0.9;
    const x0 = el.align === 'left' ? 0 : el.align === 'right' ? -w : -w / 2;
    return [x0, -hgt / 2, x0 + w, hgt / 2];
  },
  _arc(ctx, el, st, col) {
    const r = el.r || 100, a0 = ((el.start ?? 135) * Math.PI) / 180, sweep = ((el.sweep ?? 270) * Math.PI) / 180;
    ctx.lineWidth = el.width || 12; ctx.lineCap = el.cap === 'butt' ? 'butt' : 'round';
    if (el.track !== '') { ctx.save(); ctx.shadowBlur = 0; ctx.strokeStyle = el.track || 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.arc(0, 0, r, a0, a0 + sweep); ctx.stroke(); ctx.restore(); }
    const t = el.source ? this.frac(el.source, st) : 1;
    if (t !== null) {
      if (el.segments > 1) { // in Stücke geteilt (wie LED-Segmente)
        const n = el.segments, gap = sweep / n * 0.25, on = Math.round(t * n);
        ctx.strokeStyle = col; ctx.lineCap = 'butt';
        for (let i = 0; i < on; i++) { const b = a0 + (sweep / n) * i; ctx.beginPath(); ctx.arc(0, 0, r, b, b + sweep / n - gap); ctx.stroke(); }
      } else { ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(0, 0, r, a0, a0 + sweep * Math.max(0.01, t)); ctx.stroke(); }
    }
    const e = r + (el.width || 12) / 2;
    return [-e, -e, e, e];
  },
  _bar(ctx, el, st, col) {
    const w = el.w || 160, hh = el.h || 14, rad = Math.min(el.radius ?? hh / 2, hh / 2);
    const t = el.source ? this.frac(el.source, st) : 1;
    ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = el.track || 'rgba(255,255,255,0.08)'; this.rr(ctx, -w / 2, -hh / 2, w, hh, rad); ctx.fill(); ctx.restore();
    if (t !== null) {
      ctx.fillStyle = col;
      if (el.vertical) this.rr(ctx, -w / 2, hh / 2 - hh * t, w, hh * t, rad); else this.rr(ctx, -w / 2, -hh / 2, Math.max(rad * 2, w * t), hh, rad);
      ctx.fill();
    }
    return [-w / 2, -hh / 2, w / 2, hh / 2];
  },
  _rect(ctx, el) {
    const w = el.w || 100, hh = el.h || 60;
    this.rr(ctx, -w / 2, -hh / 2, w, hh, el.radius || 0);
    if (el.fill) { ctx.fillStyle = el.fill; ctx.fill(); }
    if (el.strokeW) { ctx.lineWidth = el.strokeW; ctx.strokeStyle = el.stroke || '#fff'; ctx.stroke(); }
    return [-w / 2, -hh / 2, w / 2, hh / 2];
  },
  _circle(ctx, el) {
    const r = el.r || 40;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
    if (el.fill) { ctx.fillStyle = el.fill; ctx.fill(); }
    if (el.strokeW) { ctx.lineWidth = el.strokeW; ctx.strokeStyle = el.stroke || '#fff'; ctx.stroke(); }
    return [-r, -r, r, r];
  },
  _line(ctx, el, st, col) {
    const w = el.w || 200; ctx.strokeStyle = col; ctx.lineWidth = el.strokeW || 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke();
    const p = Math.max(6, (el.strokeW || 2) / 2);
    return [-w / 2, -p, w / 2, p];
  },
  _image(ctx, el) {
    const w = el.w || 100, hh = el.h || 100, im = el.src && this.image(el.src);
    if (im) { if (el.round) { ctx.beginPath(); ctx.ellipse(0, 0, w / 2, hh / 2, 0, 0, Math.PI * 2); ctx.clip(); } ctx.drawImage(im, -w / 2, -hh / 2, w, hh); }
    else { ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.setLineDash([4, 4]); ctx.strokeRect(-w / 2, -hh / 2, w, hh); }
    return [-w / 2, -hh / 2, w / 2, hh / 2];
  },
  rr(ctx, x, y, w, hh, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, hh, r); else ctx.rect(x, y, w, hh); },

  // ---------- Vorlagen ----------
  uid() { return Math.random().toString(36).slice(2, 9); },
  T: (text, x, y, size, o = {}) => ({ type: 'text', text, x, y, size, weight: 700, color: '#ffffff', ...o }),
  A: (source, r, width, o = {}) => ({ type: 'arc', source, x: 160, y: 160, r, width, start: 135, sweep: 270, colorMode: 'temp', ...o }),
  get TEMPLATES() {
    const T = this.T, A = this.A;
    return {
      fullrings: { name: 'Vollbild-Ringe', layout: { bg: { type: 'radial', c1: '#171a30', c2: '#04050a' }, elements: [
        A('cpu', 150, 16), A('gpu', 128, 14), A('liquid', 108, 10),
        T('CPU · {cpuLoad}', 160, 100, 18, { color: '#a78bfa', weight: 600 }), T('{cpu}', 160, 160, 86),
        T('{gpu}', 118, 222, 24), T('GPU', 118, 242, 12, { color: '#9396b0', weight: 600 }),
        T('{liquid}', 202, 222, 24), T('WASSER', 202, 242, 12, { color: '#9396b0', weight: 600 })] } },
      tacho: { name: 'Tacho', layout: { bg: { type: 'radial', c1: '#1b1020', c2: '#000000' }, elements: [
        A('cpu', 146, 26, { segments: 24 }), A('cpu', 120, 2, { colorMode: 'fixed', color: 'rgba(255,255,255,.25)', track: '' }),
        T('{cpu#}', 160, 158, 118, { font: 'Bahnschrift', weight: 600 }), T('°C  CPU', 160, 222, 18, { color: '#f472b6', weight: 600, font: 'Bahnschrift' }),
        T('GPU {gpu}   ·   H₂O {liquid}', 160, 268, 15, { color: '#c4c6dc', weight: 600, font: 'Bahnschrift' })] } },
      split: { name: 'Zwei Hälften', layout: { bg: { type: 'linear', angle: 90, c1: '#1e1b4b', c2: '#3b0a2a' }, elements: [
        A('cpu', 150, 12, { start: 190, sweep: 160 }), A('gpu', 150, 12, { start: 10, sweep: 160 }),
        { type: 'line', x: 160, y: 160, w: 250, strokeW: 2, color: 'rgba(255,255,255,.25)' },
        T('CPU', 160, 58, 16, { color: '#c4b5fd', weight: 600 }), T('{cpu}', 160, 108, 70),
        T('{gpu}', 160, 212, 70), T('GPU', 160, 262, 16, { color: '#f9a8d4', weight: 600 })] } },
      neon: { name: 'Neon', layout: { bg: { type: 'solid', c1: '#000000' }, elements: [
        A('cpu', 148, 6, { colorMode: 'fixed', color: '#22d3ee', glow: 18, track: 'rgba(34,211,238,.12)' }),
        A('gpu', 132, 6, { colorMode: 'fixed', color: '#e879f9', glow: 18, track: 'rgba(232,121,249,.12)' }),
        T('{cpu}', 160, 140, 76, { color: '#22d3ee', glow: 22, font: 'Bahnschrift', weight: 400 }),
        T('{gpu}', 160, 214, 44, { color: '#e879f9', glow: 18, font: 'Bahnschrift', weight: 400 }),
        T('CPU', 160, 86, 14, { color: '#67e8f9', glow: 10, weight: 600, spacing: 4 }), T('GPU', 160, 250, 12, { color: '#f0abfc', glow: 10, weight: 600, spacing: 4 })] } },
      minimal: { name: 'Minimal', layout: { bg: { type: 'solid', c1: '#f4f1ea' }, elements: [
        T('{cpu#}', 160, 150, 150, { color: '#1a1a1a', weight: 200, font: 'Segoe UI' }),
        T('CPU °C', 160, 238, 16, { color: '#7a7466', weight: 600, spacing: 3 }),
        { type: 'bar', source: 'cpu', x: 160, y: 268, w: 120, h: 4, color: '#1a1a1a', track: 'rgba(0,0,0,.1)' }] } },
      bars: { name: 'Balken', layout: { bg: { type: 'radial', c1: '#0f1d2a', c2: '#02060a' }, elements: [
        ...[['cpu', 'CPU', 104], ['gpu', 'GPU', 160], ['liquid', 'WASSER', 216]].flatMap(([k, l, y]) => [
          T(l, 64, y - 14, 13, { align: 'left', color: '#8aa4bd', weight: 600 }), T(`{${k}}`, 256, y - 14, 18, { align: 'right' }),
          { type: 'bar', source: k, x: 160, y: y + 8, w: 192, h: 12, colorMode: 'temp' }]),
        T('{time}', 160, 56, 18, { color: '#8aa4bd', weight: 600 })] } },
      terminal: { name: 'Terminal', layout: { bg: { type: 'solid', c1: '#020a04' }, elements: [
        ...['> SYSTEM {time}', '  CPU   {cpu}  {cpuLoad}', '  GPU   {gpu}', '  H2O   {liquid}', '  PUMP  {pump}'].map((t, i) => T(t, 62, 92 + i * 34, 19, { align: 'left', font: 'Consolas', weight: 400, color: i ? '#4ade80' : '#86efac', glow: 6 })),
        { type: 'rect', x: 160, y: 262, w: 10, h: 18, fill: '#4ade80' }] } },
      clock: { name: 'Uhr + Werte', layout: { bg: { type: 'radial', c1: '#22160a', c2: '#050302' }, elements: [
        A('liquid', 150, 8, { colorMode: 'fixed', color: '#f59e0b' }),
        T('{weekday} {date}', 160, 92, 15, { color: '#fbbf24', weight: 600, spacing: 2 }),
        T('{time}', 160, 150, 78, { weight: 300 }),
        T('CPU {cpu}', 112, 220, 20, { colorMode: 'temp', source: 'cpu' }), T('GPU {gpu}', 208, 220, 20, { colorMode: 'temp', source: 'gpu' }),
        T('Wasser {liquid}', 160, 254, 14, { color: '#d6c3a5', weight: 600 })] } },
      duo: { name: 'Zwei Tachos', layout: { bg: { type: 'radial', c1: '#0e1a1a', c2: '#000' }, elements: [
        A('cpu', 62, 10, { x: 98, y: 150, start: 120, sweep: 300 }), A('gpu', 62, 10, { x: 222, y: 150, start: 120, sweep: 300 }),
        T('{cpu}', 98, 148, 34), T('CPU', 98, 182, 12, { color: '#94a3b8', weight: 600 }),
        T('{gpu}', 222, 148, 34), T('GPU', 222, 182, 12, { color: '#94a3b8', weight: 600 }),
        T('Wasser {liquid}  ·  Pumpe {pump}', 160, 252, 14, { color: '#cbd5e1', weight: 600 }), T('{time}', 160, 64, 18, { color: '#94a3b8', weight: 600 })] } },
    };
  },
  template(id) { const t = this.TEMPLATES[id]; if (!t) return null; const l = JSON.parse(JSON.stringify(t.layout)); l.elements.forEach((e) => (e.id = this.uid())); return l; },

  // ---------- Editor ----------
  FIELDS: {
    common: [['x', 'X', 'num'], ['y', 'Y', 'num'], ['rot', 'Drehung °', 'num'], ['opacity', 'Deckkraft', 'range01'], ['glow', 'Leuchten', 'num']],
    text: [['text', 'Text', 'text'], ['font', 'Schriftart', 'font'], ['size', 'Größe', 'num'], ['weight', 'Stärke', 'weight'], ['italic', 'Kursiv', 'bool'], ['align', 'Ausrichtung', 'align'], ['spacing', 'Zeichenabstand', 'num'], ['colorMode', 'Farbe', 'colorMode'], ['source', 'Farbe nach Wert', 'source'], ['color', 'Farbe', 'color'], ['outline', 'Kontur', 'num'], ['outlineColor', 'Konturfarbe', 'color']],
    arc: [['source', 'Wert', 'source'], ['r', 'Radius', 'num'], ['width', 'Dicke', 'num'], ['start', 'Start °', 'num'], ['sweep', 'Bogen °', 'num'], ['segments', 'Segmente', 'num'], ['cap', 'Enden', 'cap'], ['colorMode', 'Farbe', 'colorMode'], ['color', 'Farbe', 'color'], ['track', 'Hintergrundbogen', 'color']],
    bar: [['source', 'Wert', 'source'], ['w', 'Breite', 'num'], ['h', 'Höhe', 'num'], ['radius', 'Ecken', 'num'], ['vertical', 'Senkrecht', 'bool'], ['colorMode', 'Farbe', 'colorMode'], ['color', 'Farbe', 'color'], ['track', 'Hintergrund', 'color']],
    rect: [['w', 'Breite', 'num'], ['h', 'Höhe', 'num'], ['radius', 'Ecken', 'num'], ['fill', 'Füllung', 'color'], ['stroke', 'Rand', 'color'], ['strokeW', 'Randbreite', 'num']],
    circle: [['r', 'Radius', 'num'], ['fill', 'Füllung', 'color'], ['stroke', 'Rand', 'color'], ['strokeW', 'Randbreite', 'num']],
    line: [['w', 'Länge', 'num'], ['strokeW', 'Dicke', 'num'], ['color', 'Farbe', 'color']],
    image: [['src', 'Bild', 'image'], ['w', 'Breite', 'num'], ['h', 'Höhe', 'num'], ['round', 'Rund zuschneiden', 'bool']],
  },
  NEW: {
    text: { text: '{cpu}', size: 40, weight: 700, color: '#ffffff' }, arc: { source: 'cpu', r: 120, width: 12, start: 135, sweep: 270, colorMode: 'temp' },
    bar: { source: 'cpu', w: 160, h: 12, colorMode: 'temp' }, rect: { w: 120, h: 60, radius: 12, fill: 'rgba(255,255,255,.08)' }, circle: { r: 40, fill: '', stroke: '#ffffff', strokeW: 2 },
    line: { w: 200, strokeW: 2, color: '#ffffff' }, image: { w: 120, h: 120 },
  },
  label(el) {
    if (el.type === 'text') return '“' + String(el.text || '').slice(0, 22) + '”';
    return this.TYPES[el.type] + (el.source ? ' · ' + (this.SOURCES[el.source] || {}).label : '');
  },

  /** Öffnet den Editor. cfg = Systemanzeige-Einstellungen (wird verändert), onSave(cfg) beim Speichern */
  async open(cfg, onSave, designs = {}) {
    await this.loadFonts();
    const L = JSON.parse(JSON.stringify(cfg.mode === 'custom' && cfg.layout ? cfg.layout : this.template('fullrings')));
    L.elements.forEach((e) => (e.id = e.id || this.uid()));
    L.bg = L.bg || { type: 'radial' };
    let sel = L.elements[0] || null, stats = { cpu: 61, cpuLoad: 34, gpu: 54, gpuLoad: 20, liquid: 31.4, pump: 2000, fan: 1100 };
    const undo = []; const pushUndo = () => { undo.push(JSON.stringify(L)); if (undo.length > 60) undo.shift(); };
    const SCALE = 1.6, PX = this.SIZE * SCALE;
    const cv = h('canvas', { width: PX * devicePixelRatio, height: PX * devicePixelRatio, style: { width: PX + 'px', height: PX + 'px', borderRadius: '50%', cursor: 'default', boxShadow: '0 0 0 6px #1c1f33, 0 0 0 7px #2c3050, 0 20px 60px rgba(0,0,0,.6)' }, tabindex: 0 });
    let boxes = [], guides = null;
    const render = () => {
      const ctx = cv.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
      boxes = []; this.draw(ctx, cv.width, stats, L, 0, boxes);
      const k = cv.width / this.SIZE;
      ctx.save(); ctx.scale(k, k);
      if (guides) { ctx.strokeStyle = 'rgba(244,114,182,.8)'; ctx.lineWidth = 1 / k; ctx.setLineDash([4 / k, 4 / k]); if (guides.v) { ctx.beginPath(); ctx.moveTo(160, 0); ctx.lineTo(160, 320); ctx.stroke(); } if (guides.h) { ctx.beginPath(); ctx.moveTo(0, 160); ctx.lineTo(320, 160); ctx.stroke(); } }
      const b = boxes.find((x) => x.el === sel);
      if (b) { ctx.setLineDash([3 / k, 3 / k]); ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 1.5 / k; ctx.strokeRect(b.x0 - 3, b.y0 - 3, b.x1 - b.x0 + 6, b.y1 - b.y0 + 6); ctx.setLineDash([]); ctx.fillStyle = '#a78bfa'; ctx.fillRect(b.x1 - 1, b.y1 - 1, 8, 8); }
      ctx.restore();
    };
    const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * this.SIZE, y: ((e.clientY - r.top) / r.height) * this.SIZE }; };
    const hit = (p) => { for (let i = boxes.length - 1; i >= 0; i--) { const b = boxes[i]; if (p.x >= b.x0 - 4 && p.x <= b.x1 + 4 && p.y >= b.y0 - 4 && p.y <= b.y1 + 4) return b; } return null; };
    // Größe eines Elements gemeinsam skalieren (Mausrad / Ecke ziehen)
    const scaleEl = (el, f) => {
      for (const k of ['size', 'r', 'w', 'h', 'width', 'strokeW', 'outline']) if (typeof el[k] === 'number' && !(k === 'width' && el.type !== 'arc')) el[k] = Math.max(1, Math.round(el[k] * f * 10) / 10);
    };
    let drag = null;
    cv.addEventListener('mousedown', (e) => {
      const p = pos(e); cv.focus();
      const cur = boxes.find((x) => x.el === sel);
      if (cur && Math.abs(p.x - (cur.x1 + 3)) < 7 && Math.abs(p.y - (cur.y1 + 3)) < 7) { pushUndo(); drag = { mode: 'scale', el: sel, cx: sel.x, cy: sel.y, d0: Math.hypot(p.x - sel.x, p.y - sel.y) || 1, snap: JSON.stringify(sel) }; return; }
      const b = hit(p); sel = b ? b.el : null; refreshPanel();
      if (sel) { pushUndo(); drag = { mode: 'move', el: sel, dx: p.x - sel.x, dy: p.y - sel.y }; }
      render();
    });
    window.addEventListener('mousemove', drag_move);
    function drag_move(e) {
      if (!drag) { return; }
      const p = pos(e);
      if (drag.mode === 'move') {
        let x = Math.round(p.x - drag.dx), y = Math.round(p.y - drag.dy); guides = {};
        if (!e.altKey) { if (Math.abs(x - 160) < 5) { x = 160; guides.v = 1; } if (Math.abs(y - 160) < 5) { y = 160; guides.h = 1; } }
        drag.el.x = x; drag.el.y = y;
      } else {
        const base = JSON.parse(drag.snap); Object.assign(drag.el, base);
        KrakenWidget_scale(drag.el, Math.max(0.1, Math.hypot(p.x - drag.cx, p.y - drag.cy) / drag.d0));
      }
      render(); syncFields();
    }
    const KrakenWidget_scale = scaleEl;
    const up = () => { if (drag) { drag = null; guides = null; render(); refreshPanel(); } };
    window.addEventListener('mouseup', up);
    cv.addEventListener('wheel', (e) => { if (!sel) return; e.preventDefault(); pushUndo(); scaleEl(sel, e.deltaY < 0 ? 1.05 : 1 / 1.05); render(); syncFields(); }, { passive: false });
    cv.addEventListener('keydown', (e) => {
      if (!sel) return;
      const d = e.shiftKey ? 10 : 1;
      const mv = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
      if (mv) { e.preventDefault(); pushUndo(); sel.x += mv[0]; sel.y += mv[1]; render(); syncFields(); }
      if (e.key === 'Delete') { remove(); }
      if (e.key === 'd' && e.ctrlKey) { e.preventDefault(); duplicate(); }
    });
    const keyUndo = (e) => { if (e.ctrlKey && e.key === 'z' && undo.length && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); const prev = JSON.parse(undo.pop()); const sid = sel && sel.id; Object.assign(L, prev); sel = L.elements.find((x) => x.id === sid) || null; render(); refreshPanel(); } };
    window.addEventListener('keydown', keyUndo);

    const remove = () => { if (!sel) return; pushUndo(); L.elements.splice(L.elements.indexOf(sel), 1); sel = null; render(); refreshPanel(); };
    const duplicate = () => { if (!sel) return; pushUndo(); const c = { ...JSON.parse(JSON.stringify(sel)), id: this.uid(), x: sel.x + 12, y: sel.y + 12 }; L.elements.push(c); sel = c; render(); refreshPanel(); };
    const add = (type) => { pushUndo(); const el = { id: this.uid(), type, x: 160, y: 160, ...JSON.parse(JSON.stringify(this.NEW[type])) }; L.elements.push(el); sel = el; render(); refreshPanel(); if (type === 'image') pickImage(el, 'src'); };
    const pickImage = (obj, key) => {
      const inp = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
      inp.onchange = async () => {
        const f = inp.files[0]; if (!f) return;
        const bmp = await createImageBitmap(f); const m = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas'); c.width = Math.round(bmp.width * m); c.height = Math.round(bmp.height * m); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        obj[key] = c.toDataURL(f.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.88);
        if (key === 'src') { const asp = c.height / c.width; obj.h = Math.round((obj.w || 120) * asp); }
        await this.image(obj[key], true); render(); refreshPanel();
      };
      document.body.appendChild(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
    };

    // ---- Eigenschaften ----
    const panel = h('div.kw-props'); const list = h('div.kw-list'); const bgBox = h('div.kw-bg');
    let fieldRefs = [];
    const syncFields = () => { for (const [k, inp] of fieldRefs) if (sel && document.activeElement !== inp && inp.type === 'number') inp.value = sel[k] ?? ''; };
    const field = (obj, [k, label, kind], onChange = () => { render(); }) => {
      const set = (v) => { obj[k] = v; onChange(); };
      let ctl;
      if (kind === 'num') { ctl = h('input', { type: 'number', value: obj[k] ?? '', step: 1, onfocus: pushUndo, oninput: () => set(ctl.value === '' ? undefined : Number(ctl.value)) }); fieldRefs.push([k, ctl]); }
      else if (kind === 'range01') ctl = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: obj[k] ?? 1, oninput: () => set(Number(ctl.value)) });
      else if (kind === 'text') ctl = h('input', { type: 'text', value: obj[k] ?? '', onfocus: pushUndo, oninput: () => set(ctl.value) });
      else if (kind === 'bool') ctl = toggle(!!obj[k], (v) => { pushUndo(); set(v); });
      else if (kind === 'color') {
        const isHex = /^#[0-9a-f]{6}$/i.test(obj[k] || '');
        ctl = h('div.row', { style: { gap: '6px', flexWrap: 'nowrap' } }, [
          colorSwatch(isHex ? obj[k] : '#ffffff', (c, fin) => { if (fin) pushUndo(); set(c); txt.value = c; }, null),
          (txt = h('input', { type: 'text', value: obj[k] ?? '', placeholder: 'leer = aus', style: { width: '110px' }, onchange: () => { pushUndo(); set(txt.value); } })),
        ]);
        var txt; // eslint-disable-line no-var
      } else {
        const opts = {
          weight: [[200, 'Dünn'], [300, 'Leicht'], [400, 'Normal'], [600, 'Halbfett'], [700, 'Fett'], [900, 'Extra fett']],
          align: [['center', 'Mitte'], ['left', 'Links'], ['right', 'Rechts']],
          colorMode: [['fixed', 'Feste Farbe'], ['temp', 'Nach Temperatur (grün→rot)']],
          cap: [['round', 'Rund'], ['butt', 'Gerade']],
          source: [['', '– keiner –'], ...Object.entries(this.SOURCES).map(([id, m]) => [id, m.label])],
        }[kind];
        if (kind === 'font') {
          const all = [...this.userFonts.map((f) => [f, f + ' (eigene)']), ...this.FONTS.map((f) => [f, f])];
          if (obj[k] && !all.some((x) => x[0] === obj[k])) all.unshift([obj[k], obj[k]]);
          const sl = h('select', { onchange: () => { pushUndo(); if (sl.value === '__add') { sl.value = obj[k] || 'Segoe UI'; addFont(); return; } if (sl.value === '__name') { sl.value = obj[k] || 'Segoe UI'; nameFont(); return; } set(sl.value); document.fonts.load(this.font(obj)).then(render); } },
            [...all.map(([v, l]) => h('option', { value: v, selected: (obj[k] || 'Segoe UI') === v, style: { fontFamily: `"${v}"` } }, l)), h('option', { value: '__name' }, '✎ Installierte Schrift per Name …'), h('option', { value: '__add' }, '＋ Schriftdatei laden (.ttf/.otf) …')]);
          const nameFont = async () => { const n = await modal({ title: 'Installierte Schriftart', text: 'Name einer unter Windows installierten Schrift, z.B. „Orbitron“ oder „Montserrat“.', input: true, value: obj[k] || '' }); if (n) { set(n.trim()); document.fonts.load(this.font(obj)).then(() => { render(); refreshPanel(); }); } };
          const addFont = async () => { const added = await api('kraken:fontAdd'); if (added && added.length) { await this.loadFonts(true); set(added[0]); toast('Schrift geladen: ' + added.join(', '), 'ok'); render(); refreshPanel(); } };
          ctl = sl;
        } else if (kind === 'image') {
          ctl = h('div.row', { style: { gap: '6px' } }, [h('button.btn.sm', { onclick: () => { pushUndo(); pickImage(obj, k); } }, obj[k] ? 'Anderes Bild …' : 'Bild wählen …')]);
        } else ctl = h('select', { onchange: () => { pushUndo(); set(/^\d+$/.test(ctl.value) ? Number(ctl.value) : ctl.value); if (k === 'colorMode') refreshPanel(); } }, opts.map(([v, l]) => h('option', { value: v, selected: String(obj[k] ?? (kind === 'weight' ? 600 : kind === 'colorMode' ? 'fixed' : '')) === String(v) }, l)));
      }
      return h('label.kw-field', [h('span', label), ctl]);
    };
    const refreshPanel = () => {
      fieldRefs = [];
      // Elementliste (oben = vorne)
      list.innerHTML = '';
      [...L.elements].reverse().forEach((el) => {
        list.append(h('div.kw-item' + (el === sel ? '.active' : ''), { onclick: () => { sel = el; render(); refreshPanel(); } }, [
          h('span.kw-eye', { title: el.hidden ? 'Einblenden' : 'Ausblenden', onclick: (e) => { e.stopPropagation(); el.hidden = !el.hidden; render(); refreshPanel(); }, html: el.hidden ? '◌' : '●' }),
          h('span.grow', { html: esc(this.label(el)) }),
          h('span.kw-mini', { title: 'Nach vorne', onclick: (e) => { e.stopPropagation(); const i = L.elements.indexOf(el); if (i < L.elements.length - 1) { pushUndo(); [L.elements[i], L.elements[i + 1]] = [L.elements[i + 1], L.elements[i]]; render(); refreshPanel(); } } }, '▲'),
          h('span.kw-mini', { title: 'Nach hinten', onclick: (e) => { e.stopPropagation(); const i = L.elements.indexOf(el); if (i > 0) { pushUndo(); [L.elements[i], L.elements[i - 1]] = [L.elements[i - 1], L.elements[i]]; render(); refreshPanel(); } } }, '▼'),
        ]));
      });
      if (!L.elements.length) list.append(h('div.small.muted', 'Noch keine Elemente – oben hinzufügen.'));
      // Eigenschaften des gewählten Elements
      panel.innerHTML = '';
      if (!sel) { panel.append(h('div.small.muted', { style: { padding: '10px 0' } }, 'Element im Display anklicken oder in der Liste wählen. Ziehen = verschieben, Mausrad oder Ecke ziehen = Größe, Pfeiltasten = fein verschieben (Umschalt = 10 px), Entf = löschen, Strg+D = duplizieren, Strg+Z = rückgängig. Beim Ziehen rastet die Mitte ein (Alt = ohne Einrasten).')); return; }
      let fields = [...this.FIELDS[sel.type], ...this.FIELDS.common];
      if (sel.type === 'text' && sel.colorMode !== 'temp') fields = fields.filter((f) => f[0] !== 'source');
      if (sel.colorMode === 'temp') fields = fields.filter((f) => f[0] !== 'color');
      panel.append(h('div.row', { style: { marginBottom: '8px' } }, [h('b.grow', this.TYPES[sel.type]),
        h('button.btn.sm.ghost', { onclick: duplicate, title: 'Strg+D' }, 'Duplizieren'), h('button.btn.sm.ghost', { onclick: remove, style: { color: 'var(--bad)' } }, 'Löschen')]));
      if (sel.type === 'text') panel.append(h('div.small.muted', { style: { marginBottom: '8px', lineHeight: 1.5 } }, 'Platzhalter: {cpu} {gpu} {liquid} {cpuLoad} {gpuLoad} {pump} {fan} {time} {seconds} {date} {weekday} – mit # ohne Einheit, z.B. {cpu#}'));
      panel.append(h('div.kw-grid', fields.map((f) => field(sel, f))));
    };
    const refreshBg = () => {
      bgBox.innerHTML = '';
      const bg = L.bg;
      const fields = [['type', 'Art', 'bgType'], ['c1', bg.type === 'solid' ? 'Farbe' : 'Farbe innen/oben', 'color'], ...(bg.type === 'solid' ? [] : [['c2', 'Farbe außen/unten', 'color']]), ...(bg.type === 'linear' ? [['angle', 'Winkel °', 'num']] : [])];
      const typeSel = h('select', { onchange: () => { pushUndo(); bg.type = typeSel.value; render(); refreshBg(); } }, [['radial', 'Verlauf (rund)'], ['linear', 'Verlauf (linear)'], ['solid', 'Einfarbig']].map(([v, l]) => h('option', { value: v, selected: (bg.type || 'radial') === v }, l)));
      bgBox.append(h('div.kw-grid', [h('label.kw-field', [h('span', 'Hintergrund'), typeSel]), ...fields.slice(1).map((f) => field(bg, f)),
        h('label.kw-field', [h('span', 'Hintergrundbild'), h('div.row', { style: { gap: '6px' } }, [h('button.btn.sm', { onclick: () => { pushUndo(); pickImage(bg, 'image'); } }, bg.image ? 'Ändern …' : 'Bild wählen …'), bg.image ? h('button.btn.sm.ghost', { onclick: () => { pushUndo(); delete bg.image; render(); refreshBg(); } }, 'Entfernen') : null])]),
        bg.image ? field(bg, ['imageOpacity', 'Bild-Deckkraft', 'range01']) : null]));
    };

    // ---- Vorlagen / Designs ----
    const tplSel = h('select', { style: { width: 'auto' }, onchange: async () => {
      const v = tplSel.value; tplSel.value = '';
      if (!v) return;
      if (L.elements.length && !(await modal({ title: 'Vorlage laden?', text: 'Das aktuelle Design wird ersetzt (Strg+Z macht es rückgängig).', okLabel: 'Laden' }))) return;
      pushUndo();
      const nl = v.startsWith('d:') ? JSON.parse(JSON.stringify(designs[v.slice(2)])) : this.template(v);
      nl.elements.forEach((e) => (e.id = e.id || this.uid()));
      L.bg = nl.bg; L.elements = nl.elements; sel = null; await this.ready(L); render(); refreshPanel(); refreshBg();
    } }, [h('option', { value: '' }, 'Vorlage laden …'), ...Object.entries(this.TEMPLATES).map(([id, t]) => h('option', { value: id }, t.name)),
      ...(Object.keys(designs).length ? [h('option', { disabled: true }, '── Eigene Designs ──'), ...Object.keys(designs).map((n) => h('option', { value: 'd:' + n }, n))] : [])]);
    const saveDesign = async () => {
      const n = await modal({ title: 'Design speichern', text: 'Unter welchem Namen? Gespeicherte Designs findest du unter „Vorlage laden“.', input: true, value: '' });
      if (!n) return; const strip = JSON.parse(JSON.stringify(L)); await api('kraken:designSave', n.trim(), strip); designs[n.trim()] = strip; toast('Design gespeichert: ' + n, 'ok');
    };
    const exportDesign = () => { const b = new Blob([JSON.stringify({ alergbKrakenDesign: 1, layout: L }, null, 1)], { type: 'application/json' }); const a = h('a', { href: URL.createObjectURL(b), download: 'kraken-design.json' }); a.click(); };
    const importDesign = () => {
      const inp = h('input', { type: 'file', accept: '.json,application/json' });
      inp.onchange = async () => { try { const j = JSON.parse(await inp.files[0].text()); const nl = j.layout || j; if (!Array.isArray(nl.elements)) throw new Error(); pushUndo(); nl.elements.forEach((e) => (e.id = e.id || this.uid())); L.bg = nl.bg || { type: 'radial' }; L.elements = nl.elements; sel = null; await this.ready(L); render(); refreshPanel(); refreshBg(); toast('Design importiert', 'ok'); } catch { toast('Keine gültige Design-Datei', 'bad'); } };
      inp.click();
    };

    // ---- Fenster ----
    let alive = true;
    const close = () => { alive = false; window.removeEventListener('mousemove', drag_move); window.removeEventListener('mouseup', up); window.removeEventListener('keydown', keyUndo); bgEl.remove(); };
    const bgEl = h('div.modal-bg', [h('div.modal.kw-modal', [
      h('div.row', { style: { marginBottom: '14px' } }, [h('h2.grow', { style: { margin: 0 } }, 'Systemanzeige gestalten'), tplSel,
        h('button.btn.sm.ghost', { onclick: importDesign, html: icon('upload') + 'Import' }), h('button.btn.sm.ghost', { onclick: exportDesign, html: icon('download') + 'Export' }), h('button.btn.sm', { onclick: saveDesign, html: icon('save') + 'Als Design speichern' })]),
      h('div.kw-body', [
        h('div.kw-stage', [cv, h('div.small.muted', { style: { marginTop: '14px', textAlign: 'center' } }, 'Vorschau mit Live-Werten · Kreis = sichtbarer Bereich des Displays')]),
        h('div.kw-side', [
          h('div.kw-add', Object.entries(this.TYPES).map(([t, l]) => h('button.btn.sm', { onclick: () => add(t) }, '＋ ' + l))),
          h('div.kw-sec', 'Ebenen'), list,
          h('div.kw-sec', 'Eigenschaften'), panel,
          h('div.kw-sec', 'Hintergrund'), bgBox,
        ]),
      ]),
      h('div.row', { style: { marginTop: '14px', justifyContent: 'flex-end' } }, [
        h('button.btn.ghost', { onclick: close }, 'Abbrechen'),
        h('button.btn.primary', { onclick: async () => { cfg.mode = 'custom'; cfg.design = 'custom'; cfg.layout = JSON.parse(JSON.stringify(L)); close(); await onSave(cfg); }, html: icon('check') + 'Übernehmen & anzeigen' }),
      ]),
    ])]);
    document.getElementById('modalRoot').appendChild(bgEl);
    const tick = async () => { if (!alive) return; const st = await api('sys:stats').catch(() => null); if (st) { for (const k in st) if (st[k] !== null && st[k] !== undefined) stats[k] = st[k]; render(); } setTimeout(tick, 2000); };
    await this.ready(L); render(); refreshPanel(); refreshBg(); tick();
  },
};
window.KrakenWidget = KrakenWidget;

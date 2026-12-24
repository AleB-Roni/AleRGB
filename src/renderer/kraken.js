'use strict';
/* global h, icon, esc, toast, act, slider, toggle, colorSwatch, Pages, api, App */

/** Bild/GIF laden, zuschneiden, drehen und für das runde Kraken-Display aufbereiten */
const KrakenMedia = {
  MAX_FRAMES: 400,
  async load(file) {
    const buf = await file.arrayBuffer();
    const isGif = /gif/i.test(file.type) || /\.gif$/i.test(file.name);
    if (isGif && 'ImageDecoder' in window) {
      const dec = new ImageDecoder({ data: new Uint8Array(buf), type: 'image/gif' });
      await dec.tracks.ready; await dec.completed;
      const total = dec.tracks.selectedTrack.frameCount;
      const count = Math.min(total, this.MAX_FRAMES);
      const frames = [];
      for (let i = 0; i < count; i++) {
        const { image } = await dec.decode({ frameIndex: i });
        frames.push({ bmp: await createImageBitmap(image), delay: Math.max(20, Math.round((image.duration || 100000) / 1000)) });
        image.close();
      }
      dec.close();
      if (frames.length > 1) return { kind: 'gif', frames, name: file.name, truncated: total > count };
      return { kind: 'image', frames, name: file.name };
    }
    const bmp = await createImageBitmap(new Blob([buf], { type: file.type || 'image/png' }));
    return { kind: 'image', frames: [{ bmp, delay: 0 }], name: file.name };
  },
  /** Zeichnet einen Frame „füllend“ (cover) mit Zoom, Verschiebung und Drehung */
  draw(ctx, bmp, res, o) {
    ctx.save();
    ctx.fillStyle = o.bg || '#000'; ctx.fillRect(0, 0, res, res);
    ctx.translate(res / 2 + (o.x || 0) * res, res / 2 + (o.y || 0) * res);
    ctx.rotate(((o.rotation || 0) * Math.PI) / 2);
    const s = Math.max(res / bmp.width, res / bmp.height) * (o.zoom || 1);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, (-bmp.width * s) / 2, (-bmp.height * s) / 2, bmp.width * s, bmp.height * s);
    ctx.restore();
  },
  rgba(media, res, o) {
    const cv = new OffscreenCanvas(res, res); const ctx = cv.getContext('2d');
    this.draw(ctx, media.frames[0].bmp, res, o);
    return ctx.getImageData(0, 0, res, res).data;
  },
  async gif(media, res, o, progress) {
    const { GIFEncoder, quantize, applyPalette } = window.gifenc;
    if (cfg.mode === 'custom' && cfg.layout) await KrakenWidget.ready(cfg.layout);
    const cv = new OffscreenCanvas(res, res); const ctx = cv.getContext('2d', { willReadFrequently: true });
    const enc = GIFEncoder();
    for (let i = 0; i < media.frames.length; i++) {
      this.draw(ctx, media.frames[i].bmp, res, o);
      const px = ctx.getImageData(0, 0, res, res).data;
      const pal = quantize(px, 256);
      enc.writeFrame(applyPalette(px, pal), res, res, { palette: pal, delay: media.frames[i].delay, repeat: 0 });
      if (i % 5 === 0) { progress(i / media.frames.length); await new Promise((r) => setTimeout(r, 0)); }
    }
    enc.finish();
    return enc.bytes();
  },
};

Pages.kraken = {
  title: 'NZXT Kraken', icon: 'droplet', data: null, media: null,
  view: { zoom: 1, x: 0, y: 0, bg: '#000000' },
  async render(root) {
    if (!this.data) this.data = await api('kraken:get');
    const k = this.data;
    this.root = root; this.wasConnected = k.connected;
    root.appendChild(h('div.page-head', [
      h('div', [h('h1', 'NZXT Kraken'), h('p', 'Display, Pumpe und Lüfter deiner Kraken-Wasserkühlung – direkt, ohne NZXT CAM.')]),
      h('div.spacer'),
      k.connected ? h('div.chips', [h('span.chip', [h('b', esc(k.model)), '']), h('span.chip', ['Firmware ', h('b', esc(k.fw || '?'))]), h('span.pill.ok', 'Verbunden')]) : h('span.pill.idle', 'Nicht verbunden'),
    ]));
    if (!k.connected) {
      root.appendChild(h('div.card.empty', [
        h('div.big', { html: icon('droplet') }),
        h('h2', k.probe && k.probe.interfaces.length ? 'Kraken gefunden, aber keine Verbindung' : 'Keine Kraken gefunden'),
        h('p', { html: (k.error ? `<span style="color:var(--err)">${esc(k.error)}</span><br><br>` : '') + 'Unterstützt: Kraken X53/X63/X73 (Pumpe), Kraken Z53/Z63/Z73, Kraken 2023, 2023 Elite, 2024 Elite RGB und 2024 Plus (Pumpe, Lüfter und Display).<br><br>1. Prüfen, ob das interne USB-Kabel der Kraken am Mainboard steckt.<br>2. <b>NZXT CAM beenden</b> (auch im Infobereich) – es blockiert die Kraken.<br>AleRGB verbindet sich automatisch, sobald die Kraken frei ist.' }),
        h('div.row', { style: { justifyContent: 'center' } }, [h('button.btn.primary', { onclick: () => act(() => api('kraken:retry'), 'Verbinde erneut …'), html: icon('refresh') + 'Erneut verbinden' })]),
      ]));
      root.appendChild(this.diagCard(k));
      return;
    }
    this.stats = h('div.kstats');
    const grid = h('div.kgrid', [k.lcd ? this.displayCard(k) : null, h('div', [this.stats, ...k.channels.map((ch) => this.speedCard(ch, k))])]);
    root.appendChild(grid);
    root.appendChild(this.diagCard(k));
    this.update();
  },

  /** Zeigt, welche USB-Schnittstellen gefunden wurden und wie sie reagiert haben */
  diagCard(k) {
    const p = k.probe;
    if (!p) return h('div');
    const text = JSON.stringify(p, null, 2);
    const rows = (p.attempts || []).map((a) => `<tr><td>${esc(a.path)}</td><td>${esc(a.usagePage)}</td><td>${esc(a.mode)}</td><td>${esc(a.result || '')}</td><td>${esc((a.received || []).join(', ') || '–')}</td></tr>`).join('');
    return h('details.card.pad', { style: { marginTop: '16px' }, open: !k.connected }, [
      h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, `Diagnose · ${p.interfaces.length} USB-Schnittstelle(n) gefunden`),
      h('div', { style: { overflowX: 'auto', marginTop: '12px' }, html: `<table class="ktable"><tr><th>Schnittstelle</th><th>Usage-Page</th><th>Modus</th><th>Ergebnis</th><th>Empfangen</th></tr>${rows}</table>` }),
      h('div.row', { style: { marginTop: '12px' } }, [h('button.btn.sm', { onclick: () => { navigator.clipboard.writeText(text); toast('Diagnose kopiert – füge sie in den Chat ein', 'ok'); }, html: icon('copy') + 'Diagnose kopieren' })]),
    ]);
  },

  // ---------------- Display ----------------
  displayCard(k) {
    const res = k.lcd.res;
    this.preview = h('canvas.klcd', { width: 360, height: 360 });
    const file = h('input', { type: 'file', accept: 'image/gif,image/png,image/jpeg,image/webp,image/bmp', style: { display: 'none' }, onchange: () => file.files[0] && this.loadFile(file.files[0]) });
    const drop = h('div.kdrop', { ondragover: (e) => { e.preventDefault(); drop.classList.add('over'); }, ondragleave: () => drop.classList.remove('over'), ondrop: (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) this.loadFile(f); } }, [this.preview]);
    const v = this.view;
    const sl = (key, label, min, max, step, fmt) => { const val = h('b', fmt(v[key])); const s = slider({ min, max, step, value: v[key] }); s.addEventListener('input', () => { v[key] = Number(s.value); val.textContent = fmt(v[key]); }); return h('div.param', [h('label.pl', [label, val]), s]); };
    this.progress = h('span.small.muted');
    this.mediaInfo = h('div.small.muted', { style: { textAlign: 'center', minHeight: '18px' } }, this.media ? this.mediaLabel() : 'Noch kein Bild gewählt – die Vorschau zeigt die Temperatur-Anzeige.');
    const bright = slider({ min: 0, max: 100, value: k.lcd.brightness ?? 50 }); const bv = h('b', (k.lcd.brightness ?? 50) + ' %');
    bright.addEventListener('input', () => (bv.textContent = bright.value + ' %'));
    bright.addEventListener('change', () => act(() => api('kraken:brightness', Number(bright.value))));
    const rot = h('div.tabs', [0, 90, 180, 270].map((d) => h('button' + (k.lcd.orientation * 90 === d ? '.active' : ''), { onclick: () => act(() => api('kraken:orientation', d), `Display auf ${d}° gedreht`) }, d + '°')));
    this.uploadBtn = h('button.btn.primary', { disabled: !this.media, onclick: () => this.upload(), html: icon('upload') + 'Aufs Display übertragen' });
    const card = h('div.card.pad.kdisplay', [
      h('div.row', [h('h2.grow', { style: { margin: 0 } }, `Display · ${res}×${res}`), h('button.btn.sm', { onclick: () => act(() => api('kraken:liquid'), 'Temperatur-Anzeige aktiv'), html: icon('droplet') + 'Temperatur-Anzeige' })]),
      drop, this.mediaInfo,
      h('div.row', { style: { justifyContent: 'center' } }, [h('button.btn', { onclick: () => file.click(), html: icon('folder') + 'Datei wählen' }), h('button.btn', { onclick: () => GifBrowser.open((f) => this.loadFile(f)), html: icon('search') + 'GIF-Browser' }), this.uploadBtn, file]),
      this.progress,
      k.lcd.gif ? null : h('div.note.warn', [h('span', { html: icon('alert') }), h('div', 'Die Firmware 2.x der Kraken 2023 unterstützt keine GIFs – Standbilder funktionieren.')]),
      h('details', { open: !!this.media }, [h('summary', 'Zuschnitt anpassen'), h('div.params', { style: { marginTop: '12px' } }, [
        sl('zoom', 'Zoom', 1, 4, 0.01, (x) => Math.round(x * 100) + ' %'), sl('x', 'Verschieben ↔', -0.5, 0.5, 0.005, (x) => Math.round(x * 100)), sl('y', 'Verschieben ↕', -0.5, 0.5, 0.005, (x) => Math.round(x * 100)),
        h('div.param.inline', [h('label.pl', 'Hintergrund'), colorSwatch(v.bg, (c) => (v.bg = c))]),
      ])]),
      this.liveCard(k),
      h('div.param', [h('label.pl', ['Display-Helligkeit', bv]), bright]),
      h('div.param', [h('label.pl', 'Ausrichtung (je nach Einbaulage)'), rot]),
    ]);
    this.animate();
    return card;
  },
  liveCard(k) {
    const cfg = { ...(k.live || {}) }; const on = k.settings.display === 'live';
    const prev = h('canvas', { width: 320, height: 320, title: 'Klicken zum Gestalten', onclick: () => openEditor(), style: { width: '160px', height: '160px', borderRadius: '50%', flex: 'none', cursor: 'pointer' } });
    const designs = (k.settings && k.settings.designs) || {};
    const openEditor = () => KrakenWidget.open(cfg, async (c) => { await act(() => api('kraken:liveStart', c), 'Design übernommen – das Display zeigt es in 2 s'); App.rerender(); }, { ...designs });
    const hint = h('div.small.muted');
    const paint = async () => { if (!prev.isConnected) return; await paint1(); setTimeout(paint, 2000); };
    const paint1 = async () => {
      const st = await api('sys:stats').catch(() => null); if (!st) return;
      if (cfg.mode === 'custom' && cfg.layout) await KrakenWidget.ready(cfg.layout);
      const pc = prev.getContext('2d'); pc.setTransform(1, 0, 0, 1, 0, 0);
      KrakenLive.draw(pc, prev.width, st, cfg);
      hint.innerHTML = ''; hint.style.marginTop = '8px';
      const usesCpu = cfg.mode === 'custom' && cfg.layout ? /cpu/.test(JSON.stringify(cfg.layout.elements || [])) : (cfg.values || []).includes('cpu');
      if (st.cpu === null && usesCpu) {
        const msg = st.cpuSource === 'no-pawnio' ? '⚠ CPU-Temperatur fehlt: Der Treiber <b>PawnIO</b> ist nicht installiert – ohne ihn kann Windows die CPU-Sensoren nicht auslesen. Installieren (pawnio.eu) und die Lüftersteuerung neu starten.'
          : st.cpuSource === 'no-sensor' ? '⚠ CPU-Temperatur fehlt: Der Lüfter-Dienst läuft, findet aber keinen CPU-Sensor. Meist fehlt der Treiber <b>PawnIO</b> (pawnio.eu) – danach die Lüftersteuerung neu starten.'
          : '⚠ CPU-Temperatur fehlt: Windows gibt sie nur mit Adminrechten heraus. Dafür muss der <b>Lüfter-Dienst</b> laufen.';
        hint.append(h('div.small', { style: { color: 'var(--warn)', lineHeight: 1.45 }, html: msg }));
        if (st.cpuSource === 'needs-fanservice') hint.append(h('button.btn.sm', { style: { marginTop: '6px' }, onclick: (e) => { e.target.disabled = true; act(() => api('fans:start'), 'Windows fragt jetzt nach Adminrechten …').catch(() => (e.target.disabled = false)); } }, 'Lüfter-Dienst starten'));
        if (st.cpuSource !== 'needs-fanservice') hint.append(h('button.btn.sm', { style: { marginTop: '6px' }, onclick: () => api('app:open', 'https://pawnio.eu/') }, 'pawnio.eu öffnen'));
      }
    };
    setTimeout(paint, 50);
    const opts = [['cpu', 'CPU'], ['gpu', 'GPU'], ['liquid', 'Wasser'], ['pump', 'Pumpe']];
    const chips = h('div.chips', opts.map(([id, l]) => h('span.chip.btnchip' + ((cfg.values || []).includes(id) ? '.active' : ''), { onclick: (e) => {
      const v = new Set(cfg.values || []); v.has(id) ? v.delete(id) : v.add(id);
      cfg.values = opts.map((o) => o[0]).filter((x) => v.has(x)); e.currentTarget.classList.toggle('active'); if (on) api('kraken:liveStart', cfg);
    } }, l)));
    const cur = cfg.mode === 'custom' ? (cfg.design || 'custom') : 'c:' + (cfg.style || 'rings');
    const style = h('select', { style: { width: 'auto' }, onchange: async () => {
      const v = style.value;
      if (v.startsWith('c:')) { cfg.mode = 'classic'; cfg.style = v.slice(2); cfg.design = null; }
      else if (v === 'custom') return;
      else { cfg.mode = 'custom'; cfg.design = v; cfg.layout = v.startsWith('d:') ? JSON.parse(JSON.stringify(designs[v.slice(2)])) : KrakenWidget.template(v); }
      if (on) await api('kraken:liveStart', cfg);
      paintNow();
    } }, [
      h('optgroup', { label: 'Klassisch' }, [['rings', 'Ringe'], ['big', 'Nur ein Wert, groß'], ['accent', 'Ringe in Akzentfarbe']].map(([v, l]) => h('option', { value: 'c:' + v, selected: cur === 'c:' + v }, l))),
      h('optgroup', { label: 'Vorlagen (füllen das ganze Display)' }, Object.entries(KrakenWidget.TEMPLATES).map(([id, t]) => h('option', { value: id, selected: cur === id }, t.name))),
      ...(Object.keys(designs).length ? [h('optgroup', { label: 'Eigene Designs' }, Object.keys(designs).map((n) => h('option', { value: 'd:' + n, selected: cur === 'd:' + n }, n)))] : []),
      ...(cur === 'custom' ? [h('option', { value: 'custom', selected: true }, 'Eigenes Design (bearbeitet)')] : []),
    ]);
    const paintNow = () => { clearTimeout(this._pt); this._pt = setTimeout(paint1, 10); };
    const clock = toggle(!!cfg.clock, (v) => { cfg.clock = v; if (on) api('kraken:liveStart', cfg); });
    return h('div.card.pad', { style: { background: 'rgba(0,0,0,.18)' } }, [
      h('div.row', { style: { flexWrap: 'nowrap', gap: '16px', alignItems: 'flex-start' } }, [prev, h('div.grow', [
        h('div.row', [h('b.grow', 'Systemanzeige'), on ? h('span.pill.ok', 'Läuft') : null]),
        h('div.small.muted', { style: { margin: '4px 0 10px' } }, 'Zeigt Temperaturen live auf dem Display (alle 2 s). Wähle ein Design oder gestalte dein eigenes: Elemente frei verschieben, Größe, Schriftarten, Formen, Bilder.'),
        h('div.row', { style: { marginBottom: '10px' } }, [h('span.small.muted', 'Design:'), style, h('button.btn.sm.primary', { onclick: () => openEditor(), html: icon('edit') + 'Gestalten …' })]),
        cfg.mode === 'custom' ? null : h('div', [h('div.small.muted', { style: { marginBottom: '6px' } }, 'Werte (klassisches Design, der erste wird groß angezeigt):'), chips]),
        h('div.row', { style: { marginTop: '10px' } }, [h('span.small.muted', 'Übertragung:'), (() => { const t = h('select', { style: { width: 'auto' }, onchange: () => { cfg.transfer = t.value; if (on) api('kraken:liveStart', cfg); } }, [['auto', 'Automatisch (empfohlen)'], ['gif', 'GIF (schnell)'], ['static', 'Standbild (flackerfrei)']].map(([v, l]) => h('option', { value: v, selected: (cfg.transfer || 'auto') === v }, l))); return t; })()]),
        cfg.mode === 'custom' ? null : h('div.row', { style: { marginTop: '10px' } }, [h('span.small.muted', 'Uhrzeit'), clock, h('span.small.muted', 'Akzent'), colorSwatch(cfg.accent || '#8b5cf6', (c, f) => { cfg.accent = c; if (f && on) api('kraken:liveStart', cfg); paintNow(); }, null)]),
        hint,
        h('div.row', { style: { marginTop: '10px' } }, [on
          ? h('button.btn.sm', { onclick: () => act(() => api('kraken:liveStop'), 'Systemanzeige beendet').then(() => App.rerender()), html: icon('x') + 'Systemanzeige beenden' })
          : h('button.btn.sm.primary', { onclick: () => act(() => api('kraken:liveStart', cfg), 'Systemanzeige läuft – das erste Bild kommt in 2 s').then(() => App.rerender()), html: icon('play') + 'Systemanzeige starten' })]),
      ])]),
    ]);
  },
  mediaLabel() { const m = this.media; return `${esc(m.name)} · ${m.kind === 'gif' ? m.frames.length + ' Frames' + (m.truncated ? ` (auf ${KrakenMedia.MAX_FRAMES} gekürzt)` : '') : 'Standbild'}`; },
  async loadFile(f) {
    try {
      this.mediaInfo.textContent = 'Lade …';
      this.media = await KrakenMedia.load(f);
      if (this.media.kind === 'gif' && !this.data.lcd.gif) { toast('Diese Firmware kann keine GIFs anzeigen – es wird der erste Frame als Bild übertragen.', 'error'); this.media = { ...this.media, kind: 'image', frames: [this.media.frames[0]] }; }
      Object.assign(this.view, { zoom: 1, x: 0, y: 0 });
      App.rerender();
    } catch (e) { toast('Datei konnte nicht gelesen werden: ' + e.message, 'error'); this.mediaInfo.textContent = ''; }
  },
  async upload() {
    const k = this.data, res = k.lcd.res, m = this.media;
    // Bild wird wie bei NZXT CAM passend zur eingestellten Ausrichtung gedreht
    const o = { ...this.view, rotation: k.lcd.orientation };
    this.uploadBtn.disabled = true;
    try {
      if (m.kind === 'gif' || k.lcd.gif) {
        // Auch Standbilder gehen als GIF (1 Frame) raus – zuverlässiger und kleiner als Rohpixel,
        // besonders bei Kraken 2023/Elite (siehe liquidctl #757).
        const media = m.kind === 'gif' ? m : { ...m, frames: [{ ...m.frames[0], delay: 1000 }] };
        const bytes = await KrakenMedia.gif(media, res, o, (p) => (this.progress.textContent = `Wird vorbereitet … ${Math.round(p * 100)} %`));
        this.progress.textContent = `Übertrage ${(bytes.length / 1e6).toFixed(2)} MB …`;
        await act(() => api('kraken:upload', 'gif', bytes, m.name), m.kind === 'gif' ? 'GIF ist jetzt auf deinem Display' : 'Bild ist jetzt auf deinem Display');
      } else {
        this.progress.textContent = 'Übertrage Bild …';
        await act(() => api('kraken:upload', 'image', new Uint8Array(KrakenMedia.rgba(m, res, o)), m.name), 'Bild ist jetzt auf deinem Display');
      }
    } catch {} finally { this.progress.textContent = ''; if (this.uploadBtn) this.uploadBtn.disabled = false; }
  },
  animate() {
    const cv = this.preview; const ctx = cv.getContext('2d'); let fi = 0, next = 0;
    const loop = (ts) => {
      if (!cv.isConnected) return;
      requestAnimationFrame(loop);
      const R = cv.width; const m = this.media;
      ctx.clearRect(0, 0, R, R);
      ctx.save(); ctx.beginPath(); ctx.arc(R / 2, R / 2, R / 2 - 14, 0, Math.PI * 2); ctx.clip();
      if (m) {
        if (m.kind === 'gif' && ts >= next) { fi = (fi + 1) % m.frames.length; next = ts + m.frames[fi].delay; }
        const f = m.frames[m.kind === 'gif' ? fi : 0];
        ctx.translate(14, 14); KrakenMedia.draw(ctx, f.bmp, R - 28, this.view);
      } else if (this.data && this.data.settings && this.data.settings.display === 'live' && this.lastLive) {
        // Systemanzeige läuft: genau das zeigen, was gerade auf dem Display ist
        ctx.translate(14, 14); KrakenLive.draw(ctx, R - 28, this.lastLive, this.data.live || {});
      } else {
        const st = this.data && this.data.status;
        const g = ctx.createRadialGradient(R / 2, R / 2, 10, R / 2, R / 2, R / 2); g.addColorStop(0, '#1d1b3a'); g.addColorStop(1, '#05040d');
        ctx.fillStyle = g; ctx.fillRect(0, 0, R, R);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '600 64px "Segoe UI", sans-serif';
        ctx.fillText(st ? st.temp.toFixed(0) + '°' : '--', R / 2, R / 2 + 18);
        ctx.font = '15px "Segoe UI", sans-serif'; ctx.fillStyle = '#9396b0'; ctx.fillText('FLÜSSIGKEIT', R / 2, R / 2 + 50);
      }
      ctx.restore();
      ctx.lineWidth = 10; const ring = ctx.createConicGradient(ts / 2000, R / 2, R / 2); ['#8b5cf6', '#ec4899', '#22d3ee', '#8b5cf6'].forEach((c, i) => ring.addColorStop(i / 3, c));
      ctx.strokeStyle = ring; ctx.beginPath(); ctx.arc(R / 2, R / 2, R / 2 - 7, 0, Math.PI * 2); ctx.stroke();
    };
    requestAnimationFrame(loop);
  },

  // ---------------- Pumpe & Lüfter ----------------
  speedCard(ch, k) {
    const cfg = k.settings[ch];
    const label = ch === 'pump' ? 'Pumpe' : 'Radiator-Lüfter';
    const chart = h('div.kchart');
    const duty = slider({ min: ch === 'pump' ? 20 : 0, max: 100, value: cfg.duty }); const dv = h('b', cfg.duty + ' %');
    duty.addEventListener('input', () => (dv.textContent = duty.value + ' %'));
    duty.addEventListener('change', () => act(() => api('kraken:speed', ch, { mode: 'fixed', duty: Number(duty.value) })));
    const fixedRow = h('div.param', { style: { display: cfg.mode === 'fixed' ? '' : 'none' } }, [h('label.pl', ['Feste Leistung', dv]), duty]);
    const opts = [...Object.entries(k.presets).map(([id, p]) => ({ id, label: p.label })), { id: 'fixed', label: 'Fest' }];
    const sel = cfg.mode === 'fixed' ? 'fixed' : cfg.mode === 'curve' ? null : cfg.preset;
    const tabs = h('div.tabs', opts.map((o) => h('button' + (o.id === sel ? '.active' : ''), { onclick: () => act(() => api('kraken:speed', ch, o.id === 'fixed' ? { mode: 'fixed', duty: Number(duty.value) } : { mode: 'preset', preset: o.id }), `${label}: ${o.label}`).then(() => App.rerender()) }, o.label)));
    chart.innerHTML = this.curveSvg(cfg.mode === 'fixed' ? [[20, cfg.duty], [58, cfg.duty], [59, 100]] : cfg.mode === 'curve' && cfg.points ? cfg.points : k.presets[cfg.preset][ch]);
    const guard = stopGuard((k.settings.minDuty || {})[ch] || 0, (v) => act(() => api('kraken:minDuty', ch, v), v ? `${label}: läuft jetzt mindestens mit ${v} %` : `${label}: Stopp-Schutz aus`));
    const idBtn = h('button.btn.sm', { style: { float: 'right' }, title: 'Dreht kurz hoch und runter' + (ch === 'fan' ? ' – die Kraken-Lüfter blinken weiß' : ''), onclick: () => act(() => api('kraken:identify', ch), `${label}: dreht jetzt zweimal hoch …`), html: icon('zap') + 'Erkennen' });
    return h('div.card.pad', { style: { marginTop: '16px' } }, [idBtn, h('h2', label), tabs, guard, cfg.mode === 'curve' ? h('div.small.muted', { style: { marginTop: '8px' } }, 'Kurve aus dem aktiven Lüfterprofil – zum Ändern oben eine Vorlage wählen.') : null, chart, fixedRow, h('p.small.muted', { style: { margin: '8px 0 0' } }, 'Die Kurve richtet sich nach der Flüssigkeitstemperatur. Ab 59 °C läuft der Kanal aus Sicherheitsgründen immer mit 100 %.')]);
  },
  curveSvg(points) {
    const W = 360, H = 110, x = (t) => ((t - 20) / 40) * W, y = (d) => H - (d / 100) * H;
    const pts = [...points].sort((a, b) => a[0] - b[0]);
    const full = [[20, pts[0][1]], ...pts, [60, 100]];
    const d = full.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
    const grid = [25, 50, 75].map((v) => `<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.06)"/>`).join('');
    const labels = [20, 30, 40, 50, 60].map((t) => `<text x="${Math.min(W - 14, x(t) + 2)}" y="${H - 4}" fill="#63667f" font-size="10">${t}°</text>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:110px;margin-top:14px">${grid}<path d="${d} L${W},${H} L0,${H} Z" fill="url(#kg)" opacity=".35"/><path d="${d}" fill="none" stroke="#a78bfa" stroke-width="2.5"/>${labels}<defs><linearGradient id="kg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#8b5cf6" stop-opacity="0"/></linearGradient></defs></svg>`;
  },

  update() {
    const k = this.data;
    if (!this.root || !this.root.isConnected) return;
    if (k.connected !== this.wasConnected) return App.rerender();
    if (!this.stats || !k.status) return;
    const s = k.status;
    const tile = (label, val, sub) => h('div.card.kstat', [h('div.small.muted', label), h('div.kval', val), sub ? h('div.small.muted', sub) : null]);
    this.stats.innerHTML = '';
    this.stats.append(
      tile('Flüssigkeit', s.temp.toFixed(1) + ' °C', 'Kühlmitteltemperatur'),
      tile('Pumpe', String(s.pumpRpm), `U/min · ${s.pumpDuty} %`),
      s.fanRpm !== undefined ? tile('Lüfter', String(s.fanRpm), `U/min · ${s.fanDuty} %`) : null,
    );
    if (k.busy && this.progress && !this.progress.textContent) this.progress.textContent = 'Übertrage …';
  },
};

/** GIF-Browser: GIPHY-Suche, Trends und GIFs per Link */
const GifBrowser = {
  async open(onPick) {
    this.onPick = onPick; this.query = this.query || ''; this.offset = 0;
    this.bg = h('div.modal-bg', { onclick: (e) => e.target === this.bg && this.close() });
    this.body = h('div.gifb-body');
    const q = h('input', { type: 'text', placeholder: 'GIFs suchen, z.B. „anime“, „fire“, „cat“ …', value: this.query, onkeydown: (e) => { if (e.key === 'Enter') { this.query = q.value; this.search(true); } } });
    const link = h('input', { type: 'url', placeholder: 'Oder Link einfügen: giphy.com/…, tenor.com/…, direkter .gif-Link', onkeydown: (e) => e.key === 'Enter' && this.pick(link.value) });
    this.modal = h('div.modal.gifb', [
      h('div.row', [h('h2.grow', { style: { margin: 0 } }, 'GIF-Browser'), h('button.btn.ghost.sm', { onclick: () => this.close(), html: icon('x') })]),
      h('div.row', { style: { flexWrap: 'nowrap', marginTop: '12px' } }, [q, h('button.btn.primary', { onclick: () => { this.query = q.value; this.search(true); }, html: icon('search') + 'Suchen' })]),
      h('div.row', { style: { flexWrap: 'nowrap', marginTop: '8px' } }, [link, h('button.btn', { onclick: () => this.pick(link.value), html: icon('download') + 'Laden' })]),
      this.body,
      h('div.row', { style: { marginTop: '10px' } }, [h('span.small.dim.grow', 'Powered by GIPHY'), h('button.btn.ghost.sm', { onclick: () => this.keyForm(), html: icon('settings') + 'API-Schlüssel' })]),
    ]);
    this.bg.appendChild(this.modal);
    document.getElementById('modalRoot').appendChild(this.bg);
    setTimeout(() => q.focus(), 30);
    if (await api('gif:hasKey')) this.search(true); else this.keyForm();
  },
  close() { if (this.bg) this.bg.remove(); this.bg = null; },
  keyForm() {
    const inp = h('input', { type: 'text', placeholder: 'GIPHY-API-Schlüssel einfügen' });
    this.body.innerHTML = '';
    this.body.append(h('div.card.pad', { style: { marginTop: '14px' } }, [
      h('h2', 'Einmalig: kostenlosen GIPHY-Schlüssel anlegen'),
      h('ol.small', { style: { lineHeight: 1.8, color: 'var(--mute)', paddingLeft: '18px' } }, [
        h('li', { html: 'Auf <a href="https://developers.giphy.com/dashboard/" target="_blank">developers.giphy.com</a> kostenlos anmelden.' }),
        h('li', { html: '<b>„Create an API Key“</b> → <b>API</b> (nicht SDK) → Name z.B. „AleRGB“ → erstellen.' }),
        h('li', 'Den angezeigten API-Key kopieren und hier einfügen.'),
      ]),
      h('div.row', { style: { flexWrap: 'nowrap' } }, [inp, h('button.btn.primary', { onclick: () => act(() => api('gif:setKey', inp.value), 'Schlüssel gespeichert').then(() => this.search(true), () => {}), html: icon('save') + 'Speichern' })]),
      h('p.small.muted', { style: { marginBottom: 0 } }, 'Ohne Schlüssel kannst du trotzdem GIFs über das Link-Feld oben laden.'),
    ]));
  },
  async search(reset) {
    if (reset) { this.offset = 0; this.body.innerHTML = ''; this.grid = h('div.gifb-grid'); this.more = h('button.btn', { style: { margin: '14px auto 0', display: 'none' }, onclick: () => this.search(false) }, 'Mehr laden'); this.body.append(this.grid, h('div', { style: { textAlign: 'center' } }, this.more)); }
    this.more.textContent = 'Lädt …';
    try {
      const r = await api('gif:search', this.query, this.offset);
      this.offset = r.offset;
      if (!r.items.length && reset) this.grid.appendChild(h('div.muted', { style: { gridColumn: '1/-1', padding: '30px', textAlign: 'center' } }, 'Keine GIFs gefunden.'));
      for (const it of r.items) {
        const img = h('img', { src: it.preview, loading: 'lazy', alt: it.title });
        this.grid.appendChild(h('div.gifb-item', { title: it.title, onclick: (e) => this.pick(it.url, e.currentTarget) }, [img, it.size ? h('span.tag', (it.size / 1e6).toFixed(1) + ' MB') : null]));
      }
      this.more.style.display = r.items.length ? '' : 'none';
      this.more.textContent = 'Mehr laden';
    } catch (e) {
      this.more.style.display = 'none';
      if (/Schlüssel|benötigt/.test(e.message)) return this.keyForm();
      this.grid.appendChild(h('div.note.error', { style: { gridColumn: '1/-1' } }, [h('span', { html: icon('alert') }), h('div', esc(e.message))]));
    }
  },
  async pick(url, el) {
    if (!url) return;
    if (el) el.classList.add('loading');
    try {
      const r = await api('gif:download', url);
      const file = new File([r.data], r.name, { type: r.type });
      this.close();
      this.onPick(file);
      toast('GIF geladen – prüfe den Zuschnitt und klicke „Aufs Display übertragen“.', 'ok');
    } catch (e) { toast(e.message, 'error'); if (el) el.classList.remove('loading'); }
  },
};

/** Live-Systemanzeige für das runde Kraken-Display: Temperaturen als Ringanzeigen */
const KrakenLive = {
  META: {
    cpu: { label: 'CPU', min: 20, max: 95, unit: '°', load: 'cpuLoad' },
    gpu: { label: 'GPU', min: 20, max: 90, unit: '°', load: 'gpuLoad' },
    liquid: { label: 'WASSER', min: 20, max: 50, unit: '°', dec: 1 },
    pump: { label: 'PUMPE', min: 0, max: 3500, unit: '', rpm: true },
  },
  color(t) { // grün → gelb → rot
    const c = [[52, 211, 153], [251, 191, 36], [248, 81, 73]];
    const x = Math.max(0, Math.min(1, t)) * 2, i = Math.min(1, Math.floor(x)), f = x - i;
    return `rgb(${c[i].map((v, k) => Math.round(v + (c[i + 1][k] - v) * f)).join(',')})`;
  },
  fmt(key, v) { const m = this.META[key]; if (v === null || v === undefined) return '–'; return m.rpm ? String(v) : (m.dec ? v.toFixed(m.dec) : String(Math.round(v))) + m.unit; },
  draw(ctx, R, stats, cfg, rotation = 0) {
    if (cfg.mode === 'custom' && cfg.layout) return KrakenWidget.draw(ctx, R, stats, cfg.layout, rotation);
    const vals = (cfg.values || []).filter((k) => this.META[k]);
    ctx.save();
    ctx.translate(R / 2, R / 2); ctx.rotate((rotation * Math.PI) / 2); ctx.translate(-R / 2, -R / 2);
    const bg = ctx.createRadialGradient(R / 2, R / 2, 0, R / 2, R / 2, R / 2);
    bg.addColorStop(0, '#15172a'); bg.addColorStop(1, '#05060c');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, R, R);
    const s = R / 320; // auf 320 px ausgelegt, skaliert für 240/640
    const ring = (i, key) => {
      const m = this.META[key], v = stats[key];
      const r = R / 2 - (14 + i * 17) * s, a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
      ctx.lineCap = 'round'; ctx.lineWidth = 10 * s;
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.arc(R / 2, R / 2, r, a0, a1); ctx.stroke();
      if (v !== null && v !== undefined) {
        const t = (v - m.min) / (m.max - m.min);
        ctx.strokeStyle = key === vals[0] && cfg.accent && cfg.style === 'accent' ? cfg.accent : this.color(t);
        ctx.beginPath(); ctx.arc(R / 2, R / 2, r, a0, a0 + (a1 - a0) * Math.max(0.02, Math.min(1, t))); ctx.stroke();
      }
    };
    const rings = vals.filter((k) => !this.META[k].rpm).slice(0, 3);
    if (cfg.style !== 'big') rings.forEach((k, i) => ring(i, k));
    // Hauptwert groß in der Mitte
    const main = vals[0];
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    if (main) {
      ctx.font = `700 ${(cfg.style === 'big' ? 110 : 78) * s}px "Segoe UI", sans-serif`;
      ctx.fillText(this.fmt(main, stats[main]), R / 2, R / 2 + (cfg.style === 'big' ? 30 : 18) * s);
      ctx.font = `600 ${15 * s}px "Segoe UI", sans-serif`; ctx.fillStyle = cfg.accent || '#a78bfa';
      const ld = this.META[main].load && stats[this.META[main].load] !== null && stats[this.META[main].load] !== undefined ? ` · ${stats[this.META[main].load]} %` : '';
      ctx.fillText(this.META[main].label + ld, R / 2, R / 2 - (cfg.style === 'big' ? 62 : 52) * s);
    }
    // weitere Werte darunter
    const rest = vals.slice(1, 4);
    rest.forEach((k, i) => {
      const x = R / 2 + (i - (rest.length - 1) / 2) * 74 * s, y = R / 2 + 58 * s;
      ctx.font = `700 ${22 * s}px "Segoe UI", sans-serif`; ctx.fillStyle = '#fff'; ctx.fillText(this.fmt(k, stats[k]), x, y);
      ctx.font = `600 ${11 * s}px "Segoe UI", sans-serif`; ctx.fillStyle = '#9396b0'; ctx.fillText(this.META[k].label, x, y + 15 * s);
    });
    if (cfg.clock && stats.time) { ctx.font = `600 ${14 * s}px "Segoe UI", sans-serif`; ctx.fillStyle = '#9396b0'; ctx.fillText(stats.time, R / 2, 62 * s); }
    ctx.restore();
  },
  /** Ein Bild rendern und an die Kraken schicken (vom Hauptprozess alle 2 s angefordert) */
  async frame({ stats, cfg, res, orientation, gif, family }) {
    if (!res) return;
    if (cfg.mode === 'custom' && cfg.layout) await KrakenWidget.ready(cfg.layout);
    const cv = new OffscreenCanvas(res, res); const ctx = cv.getContext('2d', { willReadFrequently: true });
    this.draw(ctx, res, stats, cfg, orientation);
    const px = ctx.getImageData(0, 0, res, res).data;
    let payload;
    // Automatisch: Kraken Z (ältere Firmware) flackert bei GIFs → Standbild; neuere Modelle → GIF (klein & schnell)
    const transfer = cfg.transfer && cfg.transfer !== 'auto' ? cfg.transfer : family === 'z' ? 'static' : 'gif';
    if (gif && transfer !== 'static') {
      const { GIFEncoder, quantize, applyPalette } = window.gifenc;
      const enc = GIFEncoder(); const pal = quantize(px, 128);
      // Schleife mit 10 min Anzeigedauer: Manche Kraken leeren das Display, wenn ein GIF zu Ende ist (repeat -1),
      // andere zeichnen bei kurzer Dauer jede Runde neu – mit langer Dauer passiert beides nicht (neues Bild alle 2 s)
      enc.writeFrame(applyPalette(px, pal), res, res, { palette: pal, delay: 600000, repeat: 0 }); enc.finish();
      payload = { gif: enc.bytes() };
    } else payload = { rgba: new Uint8Array(px) };
    await api('kraken:liveFrame', payload).catch(() => {});
    Pages.kraken.lastLive = stats;
  },
};
window.spectra.on('krakenLive', (req) => KrakenLive.frame(req));

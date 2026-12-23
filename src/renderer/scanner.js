'use strict';
/* global h, icon, esc, toast, act, slider, api, App */
/**
 * Anschluss-Scanner: findet alle RGB-Anschlüsse (Mainboard-ARGB über OpenRGB, Nollie, NZXT)
 * und richtet sie Schritt für Schritt ein – ohne OpenRGB-Menüs.
 * NZXT meldet sein Zubehör selbst; bei ARGB-Anschlüssen hilft ein Testbild beim Bestimmen der LED-Anzahl.
 */
const Scanner = {
  async open() {
    this.bg = h('div.modal-bg', { onclick: (e) => e.target === this.bg && this.close() });
    this.box = h('div.modal.scanner');
    this.bg.appendChild(this.box);
    document.getElementById('modalRoot').appendChild(this.bg);
    await this.overview();
  },
  async close() {
    if (this.port) { await api('scan:end', this.port.id, null).catch(() => {}); this.port = null; }
    document.removeEventListener('keydown', this.keys);
    if (this.bg) this.bg.remove(); this.bg = null;
  },
  head(title, sub) {
    return h('div.row', { style: { flexWrap: 'nowrap', marginBottom: '6px' } }, [
      h('div.grow', [h('h2', { style: { margin: 0 } }, esc(title)), sub ? h('div.small.muted', { style: { marginTop: '4px' } }, esc(sub)) : null]),
      h('button.btn.ghost.sm', { onclick: () => this.close(), html: icon('x') }),
    ]);
  },

  // ---------------- Übersicht ----------------
  async overview() {
    this.box.innerHTML = '';
    this.box.append(this.head('Anschlüsse scannen', 'AleRGB sucht alle RGB-Anschlüsse in deinem PC.'), h('div.muted', { style: { padding: '30px 0', textAlign: 'center' } }, 'Suche …'));
    const r = await api('scan:ports');
    this.ports = r.ports;
    const auto = r.ports.filter((p) => p.auto), manual = r.ports.filter((p) => !p.auto);
    this.box.innerHTML = '';
    this.box.appendChild(this.head('Anschlüsse scannen', `${r.ports.length} Anschluss/Anschlüsse gefunden`));
    if (auto.length) {
      this.box.appendChild(h('h3', { style: { marginTop: '16px' } }, 'Automatisch erkannt'));
      this.box.appendChild(h('div.scan-list', auto.map((p) => h('div.scan-row', [
        h('span.dot' + (p.leds ? '.ok' : '')),
        h('div.grow', [h('b', `${esc(p.controller)} · ${esc(p.name)}`), h('div.small.muted', p.detected.length ? `${esc(p.detected.join(', '))} · ${p.leds} LEDs` : 'leer – nichts angeschlossen')]),
        p.leds ? h('span.pill.ok', 'Erkannt') : h('span.pill.idle', 'Leer'),
      ]))));
    }
    if (manual.length) {
      this.box.appendChild(h('h3', { style: { marginTop: '18px' } }, 'ARGB-Anschlüsse (Mainboard / Controller)'));
      this.box.appendChild(h('p.small.muted', { style: { margin: '0 0 8px' } }, 'Diese Anschlüsse können nicht melden, was angeschlossen ist. Der Assistent lässt jeden Anschluss kurz leuchten – du sagst, was du siehst.'));
      this.box.appendChild(h('div.scan-list', manual.map((p) => h('div.scan-row', [
        h('span.dot' + (p.leds ? '.ok' : '.connecting')),
        h('div.grow', [h('b', `${esc(p.controller)} · ${esc(p.label || p.name)}`), h('div.small.muted', p.leds ? `${p.leds} LEDs eingestellt${p.label ? ' · ' + esc(p.name) : ''}` : 'noch nicht eingerichtet')]),
        h('button.btn.sm' + (p.leds ? '' : '.primary'), { onclick: () => this.setup([p]) }, p.leds ? 'Ändern' : 'Einrichten'),
      ]))));
      const todo = manual.filter((p) => !p.leds);
      this.box.appendChild(h('div.row', { style: { marginTop: '14px', justifyContent: 'flex-end' } }, [
        h('button.btn.primary', { onclick: () => this.setup(todo.length ? todo : manual), html: icon('zap') + (todo.length ? `Alle ${todo.length} neuen nacheinander einrichten` : 'Alle neu prüfen') }),
      ]));
    }
    // OpenRGB fehlt → Mainboard-Anschlüsse unsichtbar
    if (r.openrgb.notInstalled || (!manual.some((p) => p.driver === 'openrgb') && r.openrgb.status !== 'ok')) {
      this.box.appendChild(h('div.note.info', { style: { marginTop: '16px' } }, [h('span', { html: icon('info') }), h('div.grow', [
        h('b', 'Mainboard-Anschlüsse fehlen?'),
        h('div.small.muted', r.openrgb.notInstalled ? 'Für ARGB-Anschlüsse am Mainboard, RAM und Grafikkarte nutzt AleRGB OpenRGB im Hintergrund. Es ist noch nicht installiert – AleRGB kann das für dich erledigen.' : 'OpenRGB läuft noch nicht: ' + esc(r.openrgb.message || '')),
      ]), r.openrgb.notInstalled ? h('button.btn.sm.primary', { onclick: (e) => { e.target.disabled = true; e.target.textContent = 'Installiere …'; act(() => api('driver:action', 'openrgb', 'install'), (x) => x.message).then(() => setTimeout(() => this.overview(), 15000)).catch(() => { e.target.disabled = false; e.target.textContent = 'OpenRGB installieren'; }); } }, 'OpenRGB installieren') : null]));
    }
    // Onboard-Licht und RAM brauchen OpenRGB mit Adminrechten (SMBus)
    if (r.openrgb.status === 'ok' && !r.openrgb.admin && r.openrgb.platform === 'win32') {
      this.box.appendChild(h('div.note.info', { style: { marginTop: '16px' } }, [h('span', { html: icon('info') }), h('div.grow', [
        h('b', 'Mainboard-Beleuchtung oder RAM fehlen?'),
        h('div.small.muted', 'Onboard-Licht und RAM-Riegel hängen am SMBus des Mainboards. Den erreicht OpenRGB nur mit Adminrechten (und dem PawnIO-Treiber, den der OpenRGB-Installer anbietet).'),
      ]), h('button.btn.sm.primary', { onclick: (e) => { e.target.disabled = true; e.target.textContent = 'Startet …'; act(() => api('driver:action', 'openrgb', 'restartAdmin'), (x) => x.message).then(() => setTimeout(() => this.overview(), 20000)).catch(() => { e.target.disabled = false; e.target.textContent = 'Mit Adminrechten neu starten'; }); } }, 'Mit Adminrechten neu starten')]));
    }
    if (!r.ports.length && !r.openrgb.notInstalled) this.box.appendChild(h('div.muted', { style: { padding: '20px 0' } }, 'Keine einstellbaren Anschlüsse gefunden. Läuft OpenRGB? Ist ein Nollie/NZXT-Controller per USB angeschlossen?'));
    this.box.appendChild(h('p.small.dim', { style: { margin: '16px 0 0' } }, 'Hinweis: Hersteller-Software (Armoury Crate, MSI Center, NZXT CAM, SignalRGB) vorher beenden, sonst überschreibt sie das Testbild.'));
  },

  // ---------------- Assistent ----------------
  async setup(queue) {
    this.queue = queue.slice(); this.total = queue.length; this.done = 0;
    this.next();
  },
  async next() {
    const p = this.queue.shift();
    if (!p) { toast('Fertig – deine Anschlüsse sind eingerichtet.', 'ok'); App.rerender(); return this.overview(); }
    this.port = p;
    const r = await api('scan:begin', p.id);
    this.max = r.max;
    this.stepFind();
  },
  progress() { return this.total > 1 ? `Anschluss ${this.total - this.queue.length} von ${this.total}` : ''; },
  stepFind() {
    const p = this.port;
    api('scan:show', p.id, { mode: 'find' });
    this.box.innerHTML = '';
    this.box.append(
      this.head(`${p.controller} · ${p.name}`, this.progress()),
      h('div.scan-hero', [h('div.scan-anim'), h('div', [h('h2', 'Was leuchtet jetzt?'), h('p.muted', 'Dieser Anschluss blinkt gerade bunt. Schau in deinen PC: Welcher Lüfter oder Strip blinkt?')])]),
      h('div.row', { style: { justifyContent: 'flex-end', marginTop: '16px' } }, [
        h('button.btn', { onclick: () => this.finish({ leds: 0, kind: 'strip', fans: 1, name: '' }) }, 'Nichts leuchtet'),
        h('button.btn.primary', { onclick: () => this.stepCount() }, 'Ja, es leuchtet'),
      ]),
    );
  },
  stepCount() {
    const p = this.port;
    let n = p.leds || 16; let kind = p.kind || 'ring'; let fans = p.fans || 1;
    const val = h('b', { style: { fontSize: '28px' } }, String(n));
    const sl = slider({ min: 1, max: this.max, value: n }); sl.style.width = '100%';
    const fanInp = h('input', { type: 'number', min: 1, max: 12, value: fans, style: { width: '80px' }, oninput: () => (fans = Math.max(1, Number(fanInp.value) || 1)) });
    const name = h('input', { type: 'text', value: p.label || '', placeholder: 'z.B. „Front-Lüfter“, „Heck“, „Unterboden-Strip“' });
    const show = () => { val.textContent = String(n); sl.value = n; sl.dispatchEvent(new Event('input')); api('scan:show', p.id, { mode: 'count', n }); };
    sl.addEventListener('input', () => { if (Number(sl.value) !== n) { n = Number(sl.value); val.textContent = String(n); api('scan:show', p.id, { mode: 'count', n }); } });
    const presets = [8, 12, 16, 18, 24, 32, 36, 48, 54, 60, 72];
    const kindTabs = h('div.tabs', [['ring', 'Lüfter'], ['strip', 'LED-Strip']].map(([k, l]) => h('button' + (kind === k ? '.active' : ''), { onclick: (e) => { kind = k; [...kindTabs.children].forEach((b) => b.classList.toggle('active', b === e.currentTarget)); fanRow.style.display = k === 'ring' ? '' : 'none'; } }, l)));
    const fanRow = h('div.row', { style: { display: kind === 'ring' ? '' : 'none' } }, [h('span.small.muted', 'Wie viele Lüfter hängen hintereinander an diesem Anschluss?'), fanInp]);
    const step = (d) => { n = Math.max(1, Math.min(this.max, n + d)); show(); };
    this.keys = (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); step(1); } if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); step(-1); } };
    document.addEventListener('keydown', this.keys);
    this.box.innerHTML = '';
    this.box.append(
      this.head(`${p.controller} · ${p.name}`, this.progress()),
      h('h2', { style: { marginTop: '10px' } }, 'Wie viele LEDs hat das?'),
      h('p.muted', { html: 'Jetzt leuchten die ersten LEDs <b>weiß</b>, die letzte davon <b style="color:#ff4d4d">rot</b>, jede 10. <b style="color:#4da3ff">blau</b>. Schiebe den Regler, bis die rote LED <b>genau die letzte</b> an deinem Lüfter/Strip ist.' }),
      h('div.row', { style: { flexWrap: 'nowrap', gap: '16px', marginTop: '8px' } }, [h('button.btn', { onclick: () => step(-1) }, '−'), h('div.grow', [sl]), h('button.btn', { onclick: () => step(1) }, '+'), val]),
      h('div.row', { style: { marginTop: '10px' } }, [h('span.small.muted', 'Typische Werte:'), ...presets.filter((x) => x <= this.max).map((x) => h('button.btn.sm', { onclick: () => { n = x; show(); } }, String(x)))]),
      h('p.small.dim', 'Tipp: Ein Lüfter hat meist 8, 12, 16 oder 18 LEDs – bei mehreren Lüftern in Reihe die Summe. Pfeiltasten verschieben um je 1 LED.'),
      h('div.grid', { style: { gridTemplateColumns: '1fr', gap: '10px', marginTop: '10px' } }, [h('div.row', [h('span.small.muted', 'Art:'), kindTabs]), fanRow, h('div', [h('label.small.muted', 'Name (optional)'), name])]),
      h('div.row', { style: { justifyContent: 'flex-end', marginTop: '16px' } }, [
        h('button.btn.ghost', { onclick: () => { document.removeEventListener('keydown', this.keys); this.stepFind(); } }, 'Zurück'),
        h('button.btn.primary', { onclick: () => { document.removeEventListener('keydown', this.keys); this.finish({ leds: n, kind, fans: kind === 'ring' ? fans : 1, name: name.value.trim() }); }, html: icon('check') + 'Übernehmen' }),
      ]),
    );
    show();
  },
  async finish(result) {
    const p = this.port; this.port = null;
    await act(() => api('scan:end', p.id, result), result.leds ? `${p.name}: ${result.leds} LEDs gespeichert` : `${p.name}: als leer markiert`).catch(() => {});
    setTimeout(() => this.next(), 400);
  },
};

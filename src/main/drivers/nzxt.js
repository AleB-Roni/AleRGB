'use strict';
/**
 * NZXT HUE-2-Familie – direkt per USB-HID, ohne NZXT CAM und ohne OpenRGB.
 * Unterstützt: RGB Controller (wird mit der Kraken Elite geliefert), RGB & Fan Controller,
 * Smart Device V2, HUE 2 / HUE 2 Ambient, Kraken X3 (Ring/Logo/RGB-Anschluss), Kraken 2024 Elite RGB / Plus.
 *
 * Das Besondere: Die Controller melden selbst, welches Zubehör an welchem Kanal steckt
 * (Lüfter-Typ, LED-Strip …). AleRGB legt daraus automatisch Geräte mit der richtigen LED-Anzahl an.
 *
 * Protokoll nach OpenRGB (Controllers/NZXTHue2Controller, GPL-2.0-or-later) und
 * liquidctl (driver/smart_device.py, GPL-3.0-or-later). Eigene JavaScript-Implementierung.
 */
const { Driver, Device, linearLeds, ringLeds } = require('./base');
let HID = null;
try { HID = require('node-hid'); } catch { HID = null; }

const { execFile } = require('child_process');
const VID = 0x1e71;
// Prozesse von NZXT CAM (App, Hintergrunddienst). CAM überschreibt die Farben laufend.
const CAM_RE = /^(NZXT CAM|CAM|NZXT\.CAM.*|CAM_?Service|NZXTCAM.*|CAMService)\.exe$/i;
function camProcesses() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  return new Promise((res) => execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 8 << 20 }, (e, out) => {
    res([...new Set(String(out || '').split(/\r?\n/).map((l) => (l.match(/^"([^"]+)"/) || [])[1]).filter((n) => n && CAM_RE.test(n)))]);
  }));
}
// pid → [Name, RGB-Kanäle, Protokoll, Kanalnamen?]
const MODELS = {
  0x2001: ['NZXT HUE 2', 4, 'legacy'],
  0x2002: ['NZXT HUE 2 Ambient', 2, 'legacy'],
  0x2005: ['NZXT Mainboard-RGB', 2, 'legacy'],
  0x200b: ['NZXT Mainboard-RGB', 2, 'legacy'],
  0x2006: ['NZXT Smart Device V2', 2, 'legacy'],
  0x200d: ['NZXT Smart Device V2', 2, 'legacy'],
  0x200f: ['NZXT Smart Device V2', 2, 'legacy'],
  0x2009: ['NZXT RGB & Fan Controller', 2, 'legacy'],
  0x200e: ['NZXT RGB & Fan Controller', 2, 'legacy'],
  0x2010: ['NZXT RGB & Fan Controller', 2, 'legacy'],
  0x2011: ['NZXT RGB & Fan Controller', 6, 'legacy'],
  0x2019: ['NZXT RGB & Fan Controller', 6, 'legacy'],
  0x201b: ['NZXT RGB & Fan Controller', 6, 'legacy'],
  0x201f: ['NZXT RGB & Fan Controller', 6, 'legacy'],
  0x2020: ['NZXT RGB & Fan Controller', 6, 'legacy'],
  0x2022: ['NZXT RGB & Fan Controller', 6, 'legacy'],
  0x2012: ['NZXT RGB Controller', 3, 'legacy'],
  0x2021: ['NZXT RGB Controller', 3, 'legacy'],
  0x2007: ['NZXT Kraken X', 3, 'legacy', ['RGB-Anschluss', 'Pumpen-Ring', 'Pumpen-Logo']],
  0x2014: ['NZXT Kraken X', 3, 'legacy', ['RGB-Anschluss', 'Pumpen-Ring', 'Pumpen-Logo']],
  0x3012: ['NZXT Kraken 2024 Elite RGB', 2, 'legacy'],
  0x3014: ['NZXT Kraken 2024 Plus', 1, 'plus', ['Lüfter']],
  // Kraken Z / 2023 / Elite: RGB-Anschluss für Lüfter am Pumpenkopf (wie Kanal „external“ der Kraken Z in liquidctl)
  0x3008: ['NZXT Kraken Z', 1, 'legacy', ['RGB-Anschluss (Lüfter)']],
  0x300c: ['NZXT Kraken Elite', 1, 'legacy', ['RGB-Anschluss (Lüfter)']],
  0x300e: ['NZXT Kraken 2023', 1, 'legacy', ['RGB-Anschluss (Lüfter)']],
};
// Zubehör-ID → [Name, LEDs, Art]  (Art: fan = Lüfter-Ring, strip = Leiste, ring = Pumpenring, logo)
const ACCESSORIES = {
  0x01: ['HUE+ LED-Strip', 10, 'strip'], 0x02: ['Aer RGB', 8, 'fan'],
  0x04: ['HUE 2 LED-Strip 300 mm', 10, 'strip'], 0x05: ['HUE 2 LED-Strip 250 mm', 8, 'strip'], 0x06: ['HUE 2 LED-Strip 200 mm', 6, 'strip'],
  0x07: ['HUE 2 Cable Comb', 14, 'strip'], 0x08: ['HUE 2 Cable Comb', 14, 'strip'],
  0x09: ['HUE 2 Underglow 300 mm', 15, 'strip'], 0x0a: ['HUE 2 Underglow 200 mm', 10, 'strip'],
  0x0b: ['Aer RGB 2 120 mm', 8, 'fan'], 0x0c: ['Aer RGB 2 140 mm', 8, 'fan'],
  0x10: ['Kraken X Pumpen-Ring', 8, 'ring'], 0x11: ['Kraken X Logo', 1, 'logo'],
  0x13: ['F120 RGB', 18, 'fan'], 0x14: ['F140 RGB', 18, 'fan'],
  0x15: ['F120 RGB Duo', 20, 'fan'], 0x16: ['F140 RGB Duo', 20, 'fan'],
  0x17: ['F120 RGB Core', 8, 'fan'], 0x18: ['F140 RGB Core', 8, 'fan'], 0x19: ['F120 RGB Core', 8, 'fan'],
  0x1c: ['F280 RGB Core', 16, 'fan2'], 0x1d: ['F360 RGB Core', 24, 'fan3'],
  0x1e: ['Kraken Elite Ring', 24, 'ring'], 0x1f: ['F420 RGB', 24, 'fan3'],
  0x2a: ['Kraken 2024 Plus Lüfter', 24, 'fan3'],
};
const accessory = (id) => {
  const a = ACCESSORIES[id];
  return a ? { id, name: a[0], leds: a[1], kind: a[2] } : { id, name: `Unbekanntes Zubehör (0x${id.toString(16)})`, leds: 8, kind: 'fan', unknown: true };
};

/** LED-Positionen für die Zubehörkette eines Kanals: Lüfter nebeneinander als Ringe, Strips als Linie */
function channelLayout(items) {
  // jedes Lüfter-Element wird in einzelne Ringe zerlegt (F360 Core = 3 Lüfter à 8 LEDs)
  const parts = [];
  for (const a of items) {
    const fans = a.kind === 'fan2' ? 2 : a.kind === 'fan3' ? 3 : (a.kind === 'fan' || a.kind === 'ring') ? 1 : 0;
    if (fans) { const per = a.leds / fans; for (let f = 0; f < fans; f++) parts.push({ ring: per }); }
    else parts.push({ line: a.leds });
  }
  const n = parts.length || 1; const out = [];
  parts.forEach((p, i) => {
    const pts = p.ring ? ringLeds(p.ring).map((q) => ({ x: (i + 0.1 + q.x * 0.8) / n, y: 0.1 + q.y * 0.8 })) : linearLeds(p.line).map((q) => ({ x: (i + 0.05 + q.x * 0.9) / n, y: 0.5 }));
    out.push(...pts);
  });
  return { leds: out, fans: parts.filter((p) => p.ring).length, segments: n };
}

class NzxtChannel extends Device {
  async write(c) { this.ctrl.frame[this.channel] = c; this.ctrl.dirty = true; }
}

class NzxtController {
  constructor(info, model, log) {
    this.info = info; this.name = model[0]; this.channels = model[1]; this.protocol = model[2]; this.channelNames = model[3] || null;
    this.log = log; this.frame = []; this.dirty = false; this.busy = false;
    this.size = this.protocol === 'plus' ? 512 : 64;
  }
  async open() { this.hid = await HID.HIDAsync.open(this.info.path); this.hid.on('error', () => (this.closed = true)); }
  async write(data) {
    // Manche Geräte (z.B. Kraken Elite/2023, je nach Windows-Treiber) erwarten eine vorangestellte Report-ID 0.
    // Lehnt Windows das Paket ab („Falscher Parameter“), automatisch auf das andere Format umstellen.
    const pack = () => { const b = Buffer.alloc(this.size + (this.prefix0 ? 1 : 0)); Buffer.from(data).copy(b, this.prefix0 ? 1 : 0); return b; };
    try { await this.hid.write(pack()); }
    catch (e) {
      if (this.formatFixed || !/0x00000057|parameter/i.test(e.message)) throw e;
      this.prefix0 = !this.prefix0; this.formatFixed = true;
      await this.hid.write(pack());
      this.log('info', `${this.name}: Paketformat umgestellt (${this.prefix0 ? 'mit' : 'ohne'} Report-ID 0)`);
    }
    this.formatFixed = true;
  }
  async read(ms) { const d = await this.hid.read(ms); if (!d || !d.length) return null; const a = [...d]; return this.prefix0 && a[0] === 0 && a.length > this.size ? a.slice(1) : a; }
  async clear() { for (let i = 0; i < 128; i++) if (!(await this.read(2))) return; }
  async readUntil(a, b, ms = 1500) {
    const end = Date.now() + ms;
    while (Date.now() < end) { const m = await this.read(Math.min(300, Math.max(30, end - Date.now()))); if (m && m[0] === a && m[1] === b) return m; }
    return null;
  }
  /** Fragt Firmware und angeschlossenes Zubehör ab. */
  async detect() {
    await this.clear();
    await this.write([0x10, 0x01]);
    const fw = await this.readUntil(0x11, 0x01);
    this.fw = fw ? `${fw[0x11]}.${fw[0x12]}.${fw[0x13]}` : null;
    await this.write([0x20, 0x03]);
    const m = await this.readUntil(0x21, 0x03, 2000);
    this.raw = m ? m.slice(0, 15 + this.channels * 6).map((x) => x.toString(16).padStart(2, '0')).join(' ') : null;
    this.accessories = [];
    for (let ch = 0; ch < this.channels; ch++) {
      const items = [];
      if (m) for (let k = 0; k < 6; k++) { const id = m[15 + ch * 6 + k]; if (!id) break; items.push(accessory(id)); }
      this.accessories.push(items);
    }
    // Kraken 2024 Plus meldet seine Lüfter teils nicht – OpenRGB nimmt dann 3 × 8 an
    if (this.protocol === 'plus' && !this.accessories[0].length) this.accessories[0] = [accessory(0x2a)];
    return { fw: this.fw, accessories: this.accessories, answered: !!m };
  }
  async flush() {
    if (!this.dirty || this.busy || this.closed) return;
    this.busy = true; this.dirty = false;
    try {
      for (let ch = 0; ch < this.channels; ch++) {
        const c = this.frame[ch]; if (!c) continue;
        const n = Math.min(40, c.length / 3);
        const grb = []; for (let i = 0; i < n; i++) grb.push(c[i * 3 + 1], c[i * 3], c[i * 3 + 2]);
        const bit = 1 << ch;
        if (this.protocol === 'plus') { await this.write([0x26, 0x14, bit, bit, ...grb]); continue; }
        await this.write([0x22, 0x10, bit, 0x00, ...grb.slice(0, 60)]);
        if (n > 20) await this.write([0x22, 0x11, bit, 0x00, ...grb.slice(60)]);
        // Übernahme-Befehl: OpenRGB nutzt 0x28, liquidctl beim 2023 RGB Controller 0x08 an Byte 7
        await this.write([0x22, 0xa0, bit, 0x00, 0x01, 0x00, 0x00, this.applyByte, 0x00, 0x00, 0x80, 0x00, 0x32, 0x00, 0x00, 0x01]);
      }
      this.frames = (this.frames || 0) + 1;
    } catch (e) { this.errors = (this.errors || 0) + 1; this.lastError = e.message; if (this.errors < 5) this.log('warn', `${this.name}: ${e.message}`); }
    finally { this.busy = false; }
  }
  async close() { try { await this.hid.close(); } catch {} }
}

class NzxtDriver extends Driver {
  static meta = {
    id: 'nzxt', name: 'NZXT RGB', vendor: 'NZXT',
    description: 'RGB-Lüfter an der Kraken (Z, 2023, Elite), NZXT RGB Controller, RGB & Fan Controller, Smart Device V2, HUE 2 und Kraken-Pumpenring – direkt per USB. Angeschlossene NZXT-Lüfter und -Strips werden automatisch erkannt.',
    help: 'Einfach einstecken – AleRGB erkennt die angeschlossenen NZXT-Lüfter (F120/F140 RGB, RGB Core, Aer RGB …) und HUE-2-Strips selbst. NZXT CAM dabei beenden, sonst überschreibt es die Farben. Lüfter von Fremdherstellern melden sich nicht und erscheinen als „unbekanntes Zubehör“ mit 8 LEDs.',
    defaultEnabled: true,
    fields: [{ key: 'variant', label: 'Übertragungsart (nur ändern, wenn die Farben nicht übernommen werden)', type: 'select', options: [{ value: 'auto', label: 'Automatisch' }, { value: 'openrgb', label: 'Variante A (wie OpenRGB)' }, { value: 'liquidctl', label: 'Variante B (wie liquidctl)' }], default: 'auto' }],
    actions: [{ id: 'killcam', label: 'NZXT CAM beenden' }],
  };
  async action(name) {
    if (name !== 'killcam') return super.action(name);
    const procs = await camProcesses();
    if (!procs.length) return { message: 'NZXT CAM läuft nicht.' };
    const fails = [];
    for (const p of procs) await new Promise((r) => execFile('taskkill', ['/IM', p, '/F', '/T'], { windowsHide: true }, (e) => { if (e) fails.push(p); r(); }));
    setTimeout(() => this.restart && this.restart(), 1500);
    if (fails.length) throw new Error(`Konnte ${fails.join(', ')} nicht beenden (Dienst braucht Adminrechte). Bitte im Task-Manager beenden oder in CAM unter Einstellungen „Mit Windows starten“ ausschalten.`);
    return { message: 'NZXT CAM beendet – AleRGB übernimmt jetzt die Farben. Tipp: In CAM „Mit Windows starten“ ausschalten.' };
  }
  async start() {
    if (!HID) return this.setStatus('error', 'USB-HID-Modul „node-hid“ fehlt.');
    // Alle NZXT-HID-Geräte merken – für die Diagnose, auch unbekannte
    this.seen = HID.devices().filter((d) => d.vendorId === VID).map((d) => ({ pid: '0x' + d.productId.toString(16).padStart(4, '0'), product: d.product || '', usagePage: d.usagePage !== undefined ? '0x' + d.usagePage.toString(16) : '?', interface: d.interface, bekannt: !!MODELS[d.productId] }));
    this.cam = await camProcesses();
    clearInterval(this.camTimer);
    this.camTimer = setInterval(async () => { const c = await camProcesses(); if (c.join() !== (this.cam || []).join()) { this.cam = c; this._camStatus(); } }, 10000);
    const found = []; const seen = new Set();
    for (const d of HID.devices()) {
      if (d.vendorId !== VID || !MODELS[d.productId] || seen.has(d.path)) continue;
      // Bei mehreren HID-Schnittstellen die herstellereigene nehmen
      if (d.usagePage !== undefined && d.usagePage < 0xff00 && HID.devices().some((x) => x.vendorId === VID && x.productId === d.productId && x.usagePage >= 0xff00)) continue;
      seen.add(d.path); found.push(d);
    }
    if (!found.length) return this.setStatus('idle', 'Kein NZXT-RGB-Controller angeschlossen.');
    this.ctrls = [];
    for (const info of found) {
      const ctrl = new NzxtController(info, MODELS[info.productId], this.log);
      const v = this.config.variant || 'auto';
      // Variante B (0x08) wie liquidctl bei RGB Controller 2023 und allen Kraken; sonst wie OpenRGB (0x28)
      const bFamily = [0x2012, 0x2021, 0x2007, 0x2014, 0x3008, 0x300c, 0x300e].includes(info.productId);
      ctrl.applyByte = v === 'liquidctl' || (v === 'auto' && bFamily) ? 0x08 : 0x28;
      ctrl.index = this.ctrls.length;
      try { await ctrl.open(); } catch (e) { this.log('warn', `${ctrl.name}: belegt (${e.message}) – läuft NZXT CAM?`); continue; }
      let r; try { r = await ctrl.detect(); } catch (e) { this.log('warn', `${ctrl.name}: ${e.message}`); await ctrl.close(); continue; }
      this.ctrls.push(ctrl);
      const serial = info.serialNumber || info.path.slice(-12);
      ctrl.serial = serial;
      const manual = this.config.manual || {};
      r.accessories.forEach((items, ch) => {
        // Meldet der Anschluss nichts (z.B. Fremdlüfter), gilt die im Scanner eingestellte LED-Anzahl
        const m = manual[`${serial}:${ch}`];
        if (!items.length && m && m.leds > 0) {
          const fans = m.kind === 'strip' ? 0 : Math.max(1, m.fans || 1);
          items = fans ? Array.from({ length: fans }, (_, i) => ({ name: 'Lüfter', leds: i === fans - 1 ? m.leds - Math.floor(m.leds / fans) * (fans - 1) : Math.floor(m.leds / fans), kind: 'fan' })) : [{ name: 'LED-Strip', leds: m.leds, kind: 'strip' }];
          items.manual = m;
        }
        if (!items.length) return;
        const lay = channelLayout(items);
        const label = ctrl.channelNames ? ctrl.channelNames[ch] : `Kanal ${ch + 1}`;
        const summary = summarize(items);
        const ring = items.every((a) => a.kind === 'ring' || a.kind === 'logo');
        const dev = new NzxtChannel({
          id: `nzxt:${serial}:${ch}`, name: items.manual ? (items.manual.name || `${label} · ${ctrl.name}`) : `${summary} (${label})`, vendor: ctrl.name,
          type: ring ? 'cooler' : lay.fans ? 'fan' : 'ledstrip', driver: 'nzxt', leds: lay.leds.slice(0, 40),
          aspect: lay.fans ? lay.segments : null, maxFps: 30,
          info: { kanal: ch + 1, zubehör: items.map((a) => a.name), firmware: r.fw, automatischErkannt: !items.manual },
        });
        dev.ctrl = ctrl; dev.channel = ch;
        this.devices.set(dev.id, dev);
      });
    }
    this.timer = setInterval(() => this.ctrls.forEach((c) => c.flush()), 33);
    this._camStatus();
    this.emit('changed');
  }
  _camStatus() {
    if (!this.ctrls || !this.ctrls.length) return;
    const n = [...this.devices.values()].reduce((a, d) => a + d.ledCount, 0);
    const base = `${this.ctrls.map((c) => c.name).join(', ')} · ${this.devices.size} Kanal/Kanäle erkannt · ${n} LEDs`;
    if (this.cam && this.cam.length) this.setStatus('error', `NZXT CAM läuft (${this.cam.join(', ')}) und überschreibt die Farben – „NZXT CAM beenden“ klicken. ${base}`);
    else this.setStatus('ok', base);
  }
  async diagnose() {
    const out = [];
    if (this.cam && this.cam.length) out.push({ level: 'error', text: `NZXT CAM läuft (${this.cam.join(', ')}) und überschreibt die NZXT-Farben. Unter Integrationen → NZXT RGB „NZXT CAM beenden“ klicken und in CAM „Mit Windows starten“ ausschalten.` });
    const unknown = (this.seen || []).filter((d) => !d.bekannt);
    if (unknown.length) out.push({ level: 'warn', text: `NZXT-Gerät(e) gefunden, die AleRGB noch nicht kennt: ${unknown.map((d) => `${d.pid} ${d.product}`).join(', ')}. Bitte „Diagnose kopieren“ und an den Entwickler schicken.` });
    for (const c of this.ctrls || []) out.push({ level: 'info', text: `${c.name} (PID 0x${c.info.productId.toString(16)}, Firmware ${c.fw || '?'}): Zubehör-Antwort ${c.raw ? 'erhalten' : 'FEHLT'} · ${c.frames || 0} Farb-Frames gesendet · ${c.errors || 0} Fehler${c.lastError ? ' (' + c.lastError + ')' : ''}` });
    return out;
  }
  /** Rohdaten für „Diagnose kopieren“ */
  report() {
    return { cam: this.cam, hid: this.seen, controllers: (this.ctrls || []).map((c) => ({ name: c.name, pid: '0x' + c.info.productId.toString(16), usagePage: c.info.usagePage, fw: c.fw, protocol: c.protocol, raw: c.raw, accessories: c.accessories.map((a) => a.map((x) => x.name)), frames: c.frames || 0, errors: c.errors || 0, lastError: c.lastError || null, applyByte: '0x' + c.applyByte.toString(16) })) };
  }
  /** Für den Anschluss-Scanner: erkannte Kanäle automatisch, stumme Kanäle zum manuellen Einrichten */
  ports() {
    const out = []; const manual = this.config.manual || {};
    for (const c of this.ctrls || []) c.accessories.forEach((items, ch) => {
      const name = c.channelNames ? c.channelNames[ch] : `Kanal ${ch + 1}`;
      if (items.length) out.push({ id: `nzxt:${c.index}:${ch}`, driver: 'nzxt', controller: c.name, name, auto: true, leds: items.reduce((a, x) => a + x.leds, 0), detected: items.map((a) => a.name) });
      else { const m = manual[`${c.serial}:${ch}`] || {}; out.push({ id: `nzxt:${c.index}:${ch}`, driver: 'nzxt', controller: c.name, name, auto: false, leds: m.leds || 0, max: 40, kind: m.kind || 'ring', fans: m.fans || 1, label: m.name || '' }); }
    });
    return out;
  }
  _port(id) { const [, ci, ch] = id.split(':').map(Number); const c = (this.ctrls || [])[ci]; if (!c) throw new Error('Anschluss nicht gefunden'); return { c, ch }; }
  async portBegin(id) { this._port(id); return { max: 40 }; }
  async portShow(id, colors) { const { c, ch } = this._port(id); c.frame[ch] = colors.subarray(0, 120); c.dirty = true; }
  async portEnd(id, result) {
    const { c, ch } = this._port(id);
    c.frame[ch] = new Uint8Array(120); c.dirty = true;
    if (!result) return;
    const manual = { ...(this.config.manual || {}) };
    manual[`${c.serial}:${ch}`] = { leds: Math.min(40, result.leds), kind: result.kind, fans: result.fans, name: result.name };
    this.emit('saveConfig', { manual }, { restart: true });
  }
  async stop() {
    clearInterval(this.timer); clearInterval(this.camTimer);
    for (const c of this.ctrls || []) {
      for (let ch = 0; ch < c.channels; ch++) if (c.frame[ch]) c.frame[ch] = new Uint8Array(c.frame[ch].length);
      c.dirty = true; c.busy = false; await c.flush().catch(() => {}); await c.close();
    }
    this.ctrls = []; this.clearDevices(); this.setStatus('stopped');
  }
}
/** „3 × F120 RGB Core“ statt einer langen Liste */
function summarize(items) {
  const m = new Map(); for (const a of items) m.set(a.name, (m.get(a.name) || 0) + 1);
  return [...m].map(([n, k]) => (k > 1 ? `${k} × ${n}` : n)).join(' + ');
}

module.exports = NzxtDriver;
module.exports._test = { MODELS, ACCESSORIES, channelLayout, summarize, NzxtController };

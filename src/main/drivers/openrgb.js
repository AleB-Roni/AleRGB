'use strict';
/**
 * OpenRGB SDK-Client (TCP, Standardport 6742).
 * OpenRGB unterstützt hunderte Geräte direkt: ASUS Aura, MSI Mystic Light, Gigabyte RGB Fusion, ASRock,
 * Corsair, Razer, Logitech, SteelSeries, HyperX, NZXT, Cooler Master, Lian Li, RAM (G.Skill, Kingston,
 * Corsair, TeamGroup…), GPUs (ASUS, MSI, Gigabyte, EVGA, Zotac …) u.v.m.
 */
const net = require('net');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const path = require('path');
const { Driver, Device, linearLeds, ringLeds, sleep } = require('./base');

const PKT = { COUNT: 0, DATA: 1, PROTO: 40, NAME: 50, LIST_UPDATED: 100, RESIZE_ZONE: 1000, CUSTOM_MODE: 1100, UPDATE_MODE: 1101, UPDATE_LEDS: 1050, UPDATE_ZONE: 1051 };
const CLIENT_PROTO = 3;
// Grafikkarten, RAM, Mainboards hängen am langsamen I²C/SMBus → weniger Bilder pro Sekunde
const SLOW = /^(gpu|ram|motherboard|mainboard)$/;
const TYPES = ['motherboard', 'ram', 'gpu', 'cooler', 'ledstrip', 'keyboard', 'mouse', 'mousepad', 'headset', 'headset', 'gamepad', 'light', 'speaker', 'virtual', 'storage', 'case', 'microphone', 'accessory', 'keypad', 'laptop', 'monitor'];

class Reader {
  constructor(b) { this.b = b; this.o = 0; }
  u16() { const v = this.b.readUInt16LE(this.o); this.o += 2; return v; }
  u32() { const v = this.b.readUInt32LE(this.o); this.o += 4; return v; }
  i32() { const v = this.b.readInt32LE(this.o); this.o += 4; return v; }
  str() { const n = this.u16(); const s = this.b.toString('utf8', this.o, this.o + Math.max(0, n - 1)); this.o += n; return s; }
  skip(n) { this.o += n; }
}

function parseController(buf, ver) {
  const r = new Reader(buf);
  r.u32(); // size
  const c = { type: r.i32(), name: r.str() };
  c.vendor = ver >= 1 ? r.str() : '';
  c.description = r.str(); c.version = r.str(); c.serial = r.str(); c.location = r.str();
  const nModes = r.u16(); c.activeMode = r.i32(); c.modes = [];
  for (let i = 0; i < nModes; i++) {
    const m = { idx: i, name: r.str(), value: r.i32(), flags: r.u32(), speedMin: r.u32(), speedMax: r.u32() };
    if (ver >= 3) { m.brightMin = r.u32(); m.brightMax = r.u32(); }
    m.colorsMin = r.u32(); m.colorsMax = r.u32(); m.speed = r.u32();
    if (ver >= 3) m.bright = r.u32();
    m.direction = r.u32(); m.colorMode = r.u32(); // 0 keine, 1 pro LED, 2 modusspezifisch, 3 zufällig
    const nc = r.u16(); m.colors = []; for (let k = 0; k < nc; k++) m.colors.push(r.u32());
    c.modes.push(m);
  }
  const nZones = r.u16(); c.zones = [];
  for (let i = 0; i < nZones; i++) {
    const z = { name: r.str(), type: r.i32() };
    z.min = r.u32(); z.max = r.u32(); z.count = r.u32();
    const mlen = r.u16();
    if (mlen > 0) {
      const h = r.u32(), w = r.u32(); const map = [];
      for (let k = 0; k < h * w; k++) map.push(r.u32());
      z.matrix = { w, h, map };
    }
    c.zones.push(z);
  }
  const nLeds = r.u16(); c.leds = [];
  for (let i = 0; i < nLeds; i++) { c.leds.push(r.str()); r.u32(); }
  try { const nc = r.u16(); c.colors = []; for (let i = 0; i < nc; i++) c.colors.push(r.u32()); } catch { c.colors = []; }
  return c;
}

/** Modus-Beschreibung für RGBCONTROLLER_UPDATEMODE (wie „Apply“ in OpenRGB) */
function modePacket(m, ver, colors) {
  const name = Buffer.from(m.name + '\0');
  const parts = [u32(0), i32(m.idx), u16(name.length), name, i32(m.value), u32(m.flags), u32(m.speedMin), u32(m.speedMax)];
  if (ver >= 3) parts.push(u32(m.brightMin || 0), u32(m.brightMax || 0));
  parts.push(u32(m.colorsMin), u32(m.colorsMax), u32(m.speed));
  if (ver >= 3) parts.push(u32(m.bright || 0));
  parts.push(u32(m.direction), u32(m.colorMode));
  const cols = colors || m.colors;
  parts.push(u16(cols.length), ...cols.map((c) => u32(c)));
  const b = Buffer.concat(parts); b.writeUInt32LE(b.length, 0); return b;
}
const findMode = (ctrl, re) => ctrl.modes.find((m) => re.test(m.name));

/** Berechnet LED-Positionen: Matrix-Zonen exakt, lineare Zonen als Zeilen untereinander. */
function ledLayout(ctrl) {
  const pos = []; const zones = ctrl.zones.filter((z) => z.count > 0);
  const rows = zones.length || 1;
  zones.forEach((z, zi) => {
    const y0 = rows === 1 ? 0 : zi / rows, yh = rows === 1 ? 1 : 1 / rows;
    if (z.matrix && z.matrix.w * z.matrix.h > 0) {
      const tmp = new Array(z.count).fill(null);
      for (let r = 0; r < z.matrix.h; r++) for (let c = 0; c < z.matrix.w; c++) {
        const idx = z.matrix.map[r * z.matrix.w + c];
        if (idx !== 0xffffffff && idx < z.count) tmp[idx] = { x: z.matrix.w === 1 ? 0.5 : c / (z.matrix.w - 1), y: y0 + (z.matrix.h === 1 ? 0.5 : r / (z.matrix.h - 1)) * yh };
      }
      tmp.forEach((p, i) => pos.push(p || { x: i / Math.max(1, z.count - 1), y: y0 + yh / 2 }));
    } else {
      linearLeds(z.count, y0 + yh / 2).forEach((p) => pos.push(p));
    }
  });
  return pos;
}

class OpenRGBClient {
  constructor(log) { this.log = log; this.buf = Buffer.alloc(0); this.waiters = []; this.onListUpdated = null; this.onClose = null; }
  connect(host, port) {
    return new Promise((resolve, reject) => {
      const s = net.createConnection({ host, port });
      s.setNoDelay(true);
      const to = setTimeout(() => { s.destroy(); reject(new Error('Zeitüberschreitung')); }, 5000);
      s.once('connect', () => { clearTimeout(to); this.sock = s; resolve(); });
      s.once('error', (e) => { clearTimeout(to); reject(e); });
      s.on('data', (d) => this._data(d));
      s.on('close', () => { this.sock = null; this.waiters.forEach((w) => w.reject(new Error('Verbindung getrennt'))); this.waiters = []; this.onClose && this.onClose(); });
    });
  }
  _data(d) {
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 16) {
      if (this.buf.toString('ascii', 0, 4) !== 'ORGB') { this.buf = Buffer.alloc(0); return; }
      const dev = this.buf.readUInt32LE(4), id = this.buf.readUInt32LE(8), size = this.buf.readUInt32LE(12);
      if (this.buf.length < 16 + size) return;
      const body = this.buf.subarray(16, 16 + size); this.buf = this.buf.subarray(16 + size);
      if (id === PKT.LIST_UPDATED) { this.onListUpdated && this.onListUpdated(); continue; }
      const i = this.waiters.findIndex((w) => w.id === id && w.dev === dev);
      if (i >= 0) { const w = this.waiters.splice(i, 1)[0]; clearTimeout(w.to); w.resolve(Buffer.from(body)); }
    }
  }
  send(dev, id, payload = Buffer.alloc(0)) {
    if (!this.sock) return false;
    const h = Buffer.alloc(16); h.write('ORGB', 0, 'ascii'); h.writeUInt32LE(dev, 4); h.writeUInt32LE(id, 8); h.writeUInt32LE(payload.length, 12);
    this.sock.write(Buffer.concat([h, payload]));
    return true;
  }
  request(dev, id, payload, timeout = 3000) {
    return new Promise((resolve, reject) => {
      const w = { dev, id, resolve, reject };
      w.to = setTimeout(() => { this.waiters = this.waiters.filter((x) => x !== w); reject(new Error('Keine Antwort (Paket ' + id + ')')); }, timeout);
      this.waiters.push(w);
      if (!this.send(dev, id, payload)) { clearTimeout(w.to); reject(new Error('Nicht verbunden')); }
    });
  }
  close() { if (this.sock) this.sock.destroy(); }
}

/** Schreibt eine oder mehrere Zonen eines OpenRGB-Controllers (UPDATE_ZONE_LEDS) */
class OpenRGBDevice extends Device {
  /** drv: Treiber (Protokoll, Modus-Einstellung), ctrl: Controller-Daten inkl. Modi */
  constructor(o, client, index, zones, drv, ctrl) {
    super(o); this.client = client; this.index = index; this.zones = zones; this.drv = drv; this.ctrl = ctrl;
    this.slowBus = !!(ctrl && (SLOW.test(TYPES[ctrl.type] || '') || /i2c|smbus/i.test(ctrl.location || '')));
    this.directMode = ctrl && findMode(ctrl, /^direct$/i); this.hasDirect = !!this.directMode; this.staticMode = ctrl && (findMode(ctrl, /^static$/i) || findMode(ctrl, /static|statisch|steady|fixed/i));
  }
  /** An den Controller senden – bei doppelt gemeldeten Controllern zusätzlich an die neuesten Kopien */
  _tx(id, payload) { this.client.send(this.target(), id, payload); }
  /** Nur EINE Kopie ansteuern (mehrere Schreiber vermischen bei manchen Geräten die Pakete): die neueste */
  target() { return this.extra && this.extra.length ? this.extra[this.extra.length - 1] : this.index; }
  /** LED-Namen („Key: A“ …) in der Reihenfolge unserer LEDs – für die Tastatur-Darstellung */
  ledNames() {
    if (this.type !== 'keyboard' || !this.ctrl) return undefined;
    const start = []; let o = 0; for (const z of this.ctrl.zones) { start.push(o); o += z.count; }
    return this.zones.flatMap((z) => this.ctrl.leds.slice(start[z.idx], start[z.idx] + z.count));
  }
  toJSON() { return { ...super.toJSON(), ledNames: this.ledNames(), orgb: { hasDirect: this.hasDirect, hasStatic: !!this.staticMode, mode: this.mode() } }; }
  /** 'direct' oder 'static' – Einstellung am Gerät > Voreinstellung des Treibers > automatisch */
  mode() {
    const want = (this.drv && this.drv.modeFor && this.drv.modeFor(this.id)) || 'auto';
    const def = (this.drv && this.drv.config.defaultMode) || 'auto';
    const m = want !== 'auto' ? want : def;
    if (m === 'static' && this.staticMode) return 'static';
    if (m === 'direct' || this.hasDirect || !this.staticMode) return 'direct';
    return 'static';
  }
  async write(c) {
    const mode = this.mode(); const ti = this.target(); const st = this.drv && this.drv.ctrlState ? (this.drv.ctrlState[ti] = this.drv.ctrlState[ti] || {}) : {};
    const now = Date.now();
    if (st.applied !== mode) {
      st.applied = mode; this._last = null;
      if (mode === 'direct') {
        // SetCustomMode stellt nur OpenRGB intern um – erst UpdateMode schaltet die Hardware wirklich auf Direct
        // „Wach-Wechsel“: Viele Geräte übernehmen Softwaresteuerung erst bei einem echten Moduswechsel –
        // beim ersten Mal nach dem Verbinden kurz über Static gehen (wie Herumschalten in OpenRGB)
        if (!st.kicked && this.staticMode && this.directMode) { st.kicked = true; this._tx(PKT.UPDATE_MODE, modePacket(this.staticMode, this.drv.proto)); }
        this._tx(PKT.CUSTOM_MODE);
        if (this.directMode) this._tx(PKT.UPDATE_MODE, modePacket(this.directMode, this.drv.proto));
      }
      else if (this.staticMode.colorMode !== 2) this._tx(PKT.UPDATE_MODE, modePacket(this.staticMode, this.drv.proto));
    }
    if (mode === 'static' && this.staticMode.colorMode === 2) {
      // Statischer Modus mit einer Farbe: Durchschnittsfarbe über den Modus-Befehl senden (max. 10×/s, alle 1,5 s auffrischen)
      let r = 0, g = 0, b = 0; const n = c.length / 3 || 1;
      for (let i = 0; i < c.length; i += 3) { r += c[i]; g += c[i + 1]; b += c[i + 2]; }
      const col = (Math.round(r / n)) | (Math.round(g / n) << 8) | (Math.round(b / n) << 16);
      if (col === this._lastCol && now - this._lastFull < 1500) return;
      if (now - (this._lastMode || 0) < 100 && now - this._lastFull < 1500) return;
      this._lastCol = col; this._lastFull = now; this._lastMode = now;
      const k = Math.max(1, this.staticMode.colorsMin || 1, this.staticMode.colors.length);
      this._tx(PKT.UPDATE_MODE, modePacket(this.staticMode, this.drv.proto, new Array(k).fill(col)));
      return;
    }
    // Gleiche Farben nicht dauernd neu senden (langsamer I²C-Bus bei Grafikkarten/RAM staut sonst),
    // aber alle 1,5 s auffrischen, falls das Gerät ein Paket verschluckt hat
    // Nur bei Geräten am langsamen I²C/SMBus (Grafikkarte, RAM, Mainboard). USB-Geräte bekommen wie früher jedes Bild –
    // manche (z.B. Mikrofone) fallen sonst in ihren eigenen Modus zurück.
    if (this.slowBus && this._last && this._last.length === c.length && now - this._lastFull < 1500) { let same = true; for (let i = 0; i < c.length; i++) if (this._last[i] !== c[i]) { same = false; break; } if (same) return; }
    this._last = Uint8Array.from(c); this._lastFull = now;
    // Deckt das Gerät ALLE LEDs seines Controllers ab (Tastatur, Maus, Mikrofon, Grafikkarte …), alle LEDs auf einmal senden
    // („UpdateLEDs“) – das verarbeitet jede OpenRGB-Version zuverlässig, „UpdateZone“ nicht immer (z.B. OpenRGB 1.0)
    const total = this.ctrl ? this.ctrl.zones.reduce((a, z) => a + z.count, 0) : -1;
    const zsum = this.zones.reduce((a, z) => a + z.count, 0);
    if (this.drv && this.drv.config.zoneUpdates !== true && total > 0 && zsum === total && this.ledCount === total) {
      const p = Buffer.alloc(6 + total * 4);
      p.writeUInt32LE(p.length, 0); p.writeUInt16LE(total, 4);
      // Reihenfolge: OpenRGB zählt die LEDs zonenweise in Zonen-Reihenfolge – unsere Zonenliste ist gleich sortiert
      for (let i = 0; i < total; i++) { const k = i * 3; p[6 + i * 4] = c[k]; p[7 + i * 4] = c[k + 1]; p[8 + i * 4] = c[k + 2]; }
      this._tx(PKT.UPDATE_LEDS, p);
      return;
    }
    let off = 0;
    for (const z of this.zones) {
      // Nie mehr Farben senden, als die Zone gerade groß ist (Größe kann sich durch den Scanner ändern)
      const cnt = Math.max(0, Math.min(z.count, this.ledCount - off));
      if (!cnt) { off += z.count; continue; }
      const p = Buffer.alloc(4 + 4 + 2 + cnt * 4);
      p.writeUInt32LE(p.length, 0); p.writeUInt32LE(z.idx, 4); p.writeUInt16LE(cnt, 8);
      for (let i = 0; i < cnt; i++) { const k = (off + i) * 3; p[10 + i * 4] = c[k]; p[11 + i * 4] = c[k + 1]; p[12 + i * 4] = c[k + 2]; }
      this._tx(PKT.UPDATE_ZONE, p);
      off += z.count;
    }
  }
}

/** Typische Installationsorte von OpenRGB unter Windows */
function candidatePaths() {
  const env = process.env; const out = [];
  for (const base of [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')].filter(Boolean)) out.push(path.join(base, 'OpenRGB', 'OpenRGB.exe'));
  if (env.LOCALAPPDATA) {
    out.push(path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'OpenRGB.exe'));
    const pk = path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
    try { for (const d of fs.readdirSync(pk)) if (/openrgb/i.test(d)) { const dir = path.join(pk, d); out.push(path.join(dir, 'OpenRGB.exe')); try { for (const s of fs.readdirSync(dir)) out.push(path.join(dir, s, 'OpenRGB.exe')); } catch {} } } catch {}
  }
  return out;
}
function regInstallLocation() {
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((res) => execFile('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall', '/s', '/f', 'OpenRGB', '/d'], { windowsHide: true, maxBuffer: 4 << 20 }, (e, out) => {
    const m = /(?:InstallLocation|DisplayIcon)\s+REG_\w+\s+"?([^"\r\n]+?)"?\s*$/im.exec(String(out || ''));
    if (!m) return res(null);
    const p = /\.exe$/i.test(m[1]) ? m[1].replace(/,\d+$/, '') : path.join(m[1], 'OpenRGB.exe');
    res(fs.existsSync(p) ? p : null);
  }));
}
async function findOpenRGB(configured) {
  if (configured && fs.existsSync(configured)) return configured;
  for (const p of candidatePaths()) if (fs.existsSync(p)) return p;
  return regInstallLocation();
}
/** Wann AleRGB OpenRGB zuletzt gestartet hat – gilt für alle Treiber-Instanzen (auch nach Neustarts) */
const LAUNCH = { at: 0 };
function launchOnce(drv, exe) { LAUNCH.at = Date.now(); drv.log('info', 'Starte OpenRGB im Hintergrund: ' + exe); drv.launch(exe, !!drv.config.admin); }
/** Anzahl laufender OpenRGB.exe */
function openrgbProcesses() {
  if (process.platform !== 'win32') return Promise.resolve(0);
  return new Promise((res) => execFile('tasklist', ['/FI', 'IMAGENAME eq OpenRGB.exe', '/fo', 'csv', '/nh'], { windowsHide: true }, (e, out) => res((String(out || '').match(/"OpenRGB\.exe"/gi) || []).length)));
}
function run(cmd, args, timeout = 600000) {
  return new Promise((res) => execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 8 << 20 }, (e, out, err) => res({ ok: !e, out: String(out || '') + String(err || '') })));
}

class OpenRGBDriver extends Driver {
  static meta = {
    id: 'openrgb', name: 'OpenRGB', vendor: 'Viele Hersteller',
    description: 'Universal-Treiber: ARGB-Anschlüsse und RGB von Mainboards (ASUS, MSI, Gigabyte, ASRock), RAM, Grafikkarten, Lüfter-Controller, Tastaturen, Mäuse und mehr. AleRGB startet OpenRGB unsichtbar im Hintergrund.',
    help: 'Ist OpenRGB installiert, findet und startet AleRGB es automatisch im Hintergrund – du musst in OpenRGB nichts einrichten. Noch nicht installiert? Klicke „OpenRGB installieren“ (über Windows-winget). Die LED-Anzahl der ARGB-Anschlüsse stellst du am einfachsten mit „Anschlüsse scannen“ auf der Geräte-Seite ein. Für RAM-/Mainboard-RGB beim ersten Mal den angebotenen PawnIO-Treiber mitinstallieren.',
    defaultEnabled: true,
    fields: [
      { key: 'host', label: 'Host', type: 'text', default: '127.0.0.1' },
      { key: 'port', label: 'Port', type: 'number', default: 6742 },
      { key: 'exePath', label: 'Pfad zu OpenRGB.exe (leer = automatisch suchen)', type: 'file', default: '' },
      { key: 'autoLaunch', label: 'OpenRGB automatisch im Hintergrund starten', type: 'bool', default: true },
      { key: 'defaultMode', label: 'Steuerungsmodus für alle Geräte (einzeln änderbar auf der Geräte-Seite)', type: 'select', default: 'auto', options: [{ value: 'auto', label: 'Automatisch – Direct (schnell, alle Effekte)' }, { value: 'static', label: 'Static – kompatibel (wenn Geräte bei Direct nicht reagieren)' }] },
      { key: 'admin', label: 'Mit Adminrechten starten (nötig für Mainboard-Onboard-Licht und RAM – Windows fragt beim Start nach)', type: 'bool', default: false },
    ],
    actions: [{ id: 'install', label: 'OpenRGB installieren' }, { id: 'restartAdmin', label: 'Mit Adminrechten neu starten' }],
  };
  async start() {
    this.stopped = false;
    this._loop();
  }
  async _loop() {
    if (this.looping) return; // nur eine Verbindungsschleife pro Treiber
    this.looping = true;
    try {
      while (!this.stopped) {
        try { await this._connect(); return; }
        catch (e) {
          if (this.config.autoLaunch !== false && process.platform === 'win32') {
            const exe = await findOpenRGB(this.config.exePath);
            if (!exe) this.notInstalled = true;
            else {
              this.exe = exe; this.notInstalled = false;
              const running = await openrgbProcesses();
              const recent = Date.now() - LAUNCH.at < 90000; // gerade erst gestartet/aufgeräumt → nur warten
              if (running > 1 && !recent) {
                // Mehrere Instanzen streiten sich um die Geräte → alle beenden, genau eine neu starten
                LAUNCH.at = Date.now(); // sperrt sofort weitere Starts (auch aus parallel neu gestarteten Treibern)
                this.log('warn', `${running} OpenRGB-Instanzen gefunden – räume auf und starte eine neu`);
                this.setStatus('connecting', `${running} OpenRGB-Instanzen liefen gleichzeitig – starte sauber neu …`);
                await run('taskkill', ['/IM', 'OpenRGB.exe', '/F'], 20000); await sleep(1500);
                if (await openrgbProcesses() > 0) {
                  // Eine Instanz läuft mit Adminrechten → nur mit Adminrechten beendbar (Windows fragt einmal nach)
                  this.log('warn', 'OpenRGB-Instanz mit Adminrechten läuft noch – beende sie mit Adminrechten');
                  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Start-Process -FilePath taskkill.exe -ArgumentList '/IM','OpenRGB.exe','/F' -Verb RunAs -WindowStyle Hidden -Wait"], 60000);
                  await sleep(1500);
                }
                if (!this.stopped) launchOnce(this, exe);
                else LAUNCH.at = 0; // Aufräumen wurde unterbrochen → nächster Treiber darf sofort starten
              } else if (running >= 1) {
                // läuft schon – vermutlich noch in der Geräteerkennung: warten statt neu starten
                this.setStatus('connecting', 'OpenRGB läuft und erkennt noch Geräte (kann bis zu 60 s dauern) …');
              } else if (!recent) {
                launchOnce(this, exe);
                this.setStatus('connecting', 'OpenRGB wird im Hintergrund gestartet …');
              }
              if (await this._waitConnect(90000)) return;
              continue;
            }
          }
          this.setStatus(this.notInstalled ? 'setup' : 'error', this.notInstalled
            ? 'OpenRGB ist nicht installiert – für Mainboard-, RAM- und GPU-RGB „OpenRGB installieren“ klicken.'
            : `Kein OpenRGB-Server auf ${this.config.host}:${this.config.port} (${e.code || e.message}). Neuer Versuch in 5 s.`);
          await sleep(this.notInstalled ? 15000 : 5000);
        }
      }
    } finally { this.looping = false; }
  }
  /** Wiederholt die Verbindung, bis OpenRGB antwortet (oder die Zeit abläuft) */
  async _waitConnect(ms) {
    const end = Date.now() + ms;
    while (!this.stopped && Date.now() < end) { await sleep(3000); try { await this._connect(); return true; } catch {} }
    return false;
  }
  /** Liste neu einlesen, ohne OpenRGB neu zu starten („Neu suchen“) */
  async refresh() { if (this.client) return this._enumerate(); return this._loop(); }
  /** Startet OpenRGB unsichtbar – optional mit Adminrechten (UAC), damit SMBus-Geräte (Mainboard, RAM) gefunden werden */
  launch(exe, admin) {
    try {
      if (admin) {
        const ps = `Start-Process -FilePath '${exe.replace(/'/g, "''")}' -ArgumentList '--server','--noautoconnect','--startminimized' -Verb RunAs -WindowStyle Hidden`;
        spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, stdio: 'ignore' });
      } else spawn(exe, ['--server', '--noautoconnect', '--startminimized'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } catch (err) { this.log('warn', err.message); }
  }
  async action(name) {
    if (name === 'restartAdmin') {
      if (process.platform !== 'win32') throw new Error('Nur unter Windows.');
      const exe = await findOpenRGB(this.config.exePath);
      if (!exe) throw new Error('OpenRGB ist nicht installiert.');
      // laufendes OpenRGB (ohne Adminrechte) beenden und mit Adminrechten neu starten
      clearInterval(this._poll);
      if (this.client) { this.client.onClose = null; this.client.close(); this.client = null; }
      this.clearDevices();
      await run('taskkill', ['/IM', 'OpenRGB.exe', '/F'], 20000);
      await sleep(1500);
      LAUNCH.at = 0; // sofortiger Neustart erlaubt
      // Der anschließende Treiber-Neustart (wegen admin: true) startet OpenRGB genau einmal mit Adminrechten
      return { patch: { admin: true }, message: 'OpenRGB wird mit Adminrechten neu gestartet. Mainboard- und RAM-Beleuchtung erscheinen nach etwa 10–20 Sekunden.' };
    }
    if (name !== 'install') return super.action(name);
    if (process.platform !== 'win32') throw new Error('Nur unter Windows.');
    const existing = await findOpenRGB(this.config.exePath);
    if (existing) return { patch: { exePath: existing }, message: 'OpenRGB ist bereits installiert: ' + existing };
    const w = await run('winget', ['--version'], 20000);
    if (!w.ok) throw new Error('winget fehlt auf diesem PC. Bitte OpenRGB von openrgb.org installieren.');
    this.setStatus('connecting', 'Installiere OpenRGB über winget … (kann 1–2 Minuten dauern)');
    let id = 'CalcProgrammer1.OpenRGB';
    const search = await run('winget', ['search', 'OpenRGB', '--accept-source-agreements'], 60000);
    const m = /\b([\w.-]*OpenRGB[\w.-]*)\s+\S*\d/i.exec(search.out.split('\n').find((l) => /openrgb/i.test(l) && /\./.test(l)) || '');
    if (m && /\./.test(m[1])) id = m[1];
    const r = await run('winget', ['install', '--id', id, '-e', '--silent', '--accept-package-agreements', '--accept-source-agreements'], 600000);
    const exe = await findOpenRGB('');
    if (!exe) throw new Error('Installation nicht erfolgreich: ' + (r.out.trim().split('\n').pop() || 'unbekannter Fehler') + ' – alternativ von openrgb.org installieren.');
    this.notInstalled = false;
    return { patch: { exePath: exe, autoLaunch: true }, message: 'OpenRGB installiert – wird jetzt im Hintergrund gestartet.' };
  }
  async _connect() {
    if (this.client) return; // schon verbunden – keine zweite Verbindung öffnen
    if (this._connecting) throw new Error('Verbindung läuft bereits');
    this._connecting = true;
    try {
      this.setStatus('connecting', 'Verbinde …');
      const c = new OpenRGBClient(this.log);
      await c.connect(this.config.host || '127.0.0.1', Number(this.config.port) || 6742);
      if (this.stopped) { c.close(); return; }
      this.client = c;
      let ver = 0;
      try { const b = await c.request(0, PKT.PROTO, u32(CLIENT_PROTO), 5000); ver = Math.min(CLIENT_PROTO, b.readUInt32LE(0)); } catch { ver = 0; }
      this.proto = ver;
      const name = Buffer.from('AleRGB\0'); c.send(0, PKT.NAME, name);
      c.onListUpdated = () => { clearTimeout(this._relist); this._relist = setTimeout(() => this._enumerate().catch((e) => this.log('warn', e.message)), 500); };
      c.onClose = () => {
        if (this.client === c) this.client = null;
        clearInterval(this._poll); this.clearDevices();
        if (!this.stopped) { this.setStatus('error', 'Verbindung zu OpenRGB verloren – verbinde neu …'); setTimeout(() => this._loop(), 3000); }
      };
      this.ctrlState = {};
      this.setStatus('connecting', 'Verbunden – lese Geräte von OpenRGB …');
      await this._enumerate();
      // Nachfragen: solange die Liste fehlt alle 5 s, danach alle 15 s prüfen, ob sich die Geräteanzahl geändert hat
      // (OpenRGB beantwortet während der Geräteerkennung keine Listenanfragen und meldet Änderungen nicht immer)
      clearInterval(this._poll);
      let tick = 0;
      this._poll = setInterval(async () => {
        if (this.stopped || !this.client || this._enumerating) return;
        tick++;
        // Alle 30 s Direktsteuerung erneut anfordern – falls OpenRGB (Profil/Plugin) oder andere Software den Modus zurückgesetzt hat
        if (tick % 6 === 0) for (const k in this.ctrlState) this.ctrlState[k] = { kicked: this.ctrlState[k].kicked }; // beim nächsten Bild Modus (Direct/Static) erneut setzen
        const incomplete = this.status !== 'ok' || !this.ctrls || !this.ctrls.length;
        if (!incomplete && tick % 3) return;
        try {
          const n = (await this.client.request(0, PKT.COUNT, undefined, 4000)).readUInt32LE(0);
          if (incomplete || n !== (this.ctrls || []).length) await this._enumerate();
        } catch { if (incomplete) this.setStatus('connecting', 'Verbunden – OpenRGB erkennt noch Geräte (kann bis zu 60 s dauern) …'); }
      }, 5000);
    } finally { this._connecting = false; }
  }
  zoneKey(ctrl, zi) { return `${(ctrl.serial || ctrl.location || ctrl.name).replace(/\s+/g, '_')}:${zi}`; }
  async _enumerate() {
    // Nicht parallel einlesen; kommt währenddessen eine Änderung, danach noch einmal
    if (this._enumerating) { this._enumAgain = true; return; }
    this._enumerating = true;
    try { do { this._enumAgain = false; await this._enumerateOnce(); } while (this._enumAgain && !this.stopped); }
    finally { this._enumerating = false; }
  }
  async _enumerateOnce() {
    const c = this.client; if (!c) return;
    let n;
    try { n = (await c.request(0, PKT.COUNT, undefined, 8000)).readUInt32LE(0); }
    catch (e) {
      if (!this.ctrls || !this.ctrls.length) this.setStatus('connecting', 'Verbunden – OpenRGB erkennt noch Geräte (kann bis zu 60 s dauern) …');
      this.log('warn', 'OpenRGB antwortet gerade nicht (Geräteliste) – frage gleich erneut'); return;
    }
    const devices = new Map(); const empty = []; const ctrls = []; const seenBase = new Map();
    const seenIdent = new Set(); const hidden = []; let dupes = 0; const identDevs = new Map();
    const shapes = this.config.zones || {};
    let failed = 0;
    for (let i = 0; i < n; i++) {
      let ctrl;
      try { ctrl = parseController(await c.request(i, PKT.DATA, this.proto > 0 ? u32(this.proto) : Buffer.alloc(0), 10000), this.proto); }
      catch (e) {
        // Einzelnes Gerät antwortet nicht (OpenRGB beschäftigt) → bisherigen Stand dieses Geräts behalten
        failed++; const old = (this.ctrls || []).find((x) => x.index === i);
        if (old) { ctrls.push(old); for (const [id, d] of this.devices) if (d.index === i) devices.set(id, d); }
        continue;
      }
      ctrl.index = i; ctrls.push(ctrl);
      // Derselbe Controller doppelt (z.B. weil eine zweite OpenRGB-Instanz Geräte übernommen hat) → nur einmal
      const ident = `${ctrl.name}|${ctrl.location}|${ctrl.serial}|${ctrl.zones.reduce((a, z) => a + z.count, 0)}`;
      if (seenIdent.has(ident)) {
        dupes++;
        // OpenRGB hängt bei wiederholter Geräteerkennung neue Kopien an – die alten sind oft „tot“.
        // Deshalb an die neueste Kopie senden.
        for (const d of identDevs.get(ident) || []) { d.extra = [i]; }
        continue;
      }
      seenIdent.add(ident);
      // Gerät wird schon von einem eigenen AleRGB-Treiber gesteuert (Nollie, NZXT …) → OpenRGB-Variante ausblenden
      const owner = this.ownedBy && this.ownedBy(ctrl);
      if (owner) { hidden.push(`${ctrl.name} (über ${owner})`); continue; }
      // Stabile ID: Seriennummer/Ort statt Listenposition – bleibt gleich, wenn OpenRGB die Reihenfolge ändert
      let base = (ctrl.serial || ctrl.location || ctrl.name).replace(/\s+/g, '_');
      const k = seenBase.get(base) || 0; seenBase.set(base, k + 1); if (k) base += '#' + (k + 1);
      ctrl.base = base;
      ctrl.zones.forEach((z, zi) => { z.idx = zi; z.resizable = z.min !== z.max && !z.matrix; });
      const fixed = ctrl.zones.filter((z) => !z.resizable && z.count > 0);
      const argb = ctrl.zones.filter((z) => z.resizable && z.count > 0);
      if (!fixed.length && !argb.length) empty.push(ctrl.name);
      if (ctrl.zones.some((z) => z.resizable && z.count === 0)) empty.push(`${ctrl.name}: ${ctrl.zones.filter((z) => z.resizable && z.count === 0).map((z) => z.name).join(', ')}`);
      // Feste LEDs (z.B. Onboard-Beleuchtung, Tastatur) als ein Gerät
      if (fixed.length) {
        const sub = { ...ctrl, zones: fixed };
        const hasMatrix = fixed.find((z) => z.matrix);
        const id = `openrgb:${base}`;
        devices.set(id, new OpenRGBDevice({
          id, name: ctrl.name, vendor: ctrl.vendor || 'OpenRGB', type: TYPES[ctrl.type] || 'other', driver: 'openrgb', leds: ledLayout(sub),
          aspect: hasMatrix ? hasMatrix.matrix.w / Math.max(1, hasMatrix.matrix.h) / 1.2 : null,
          maxFps: SLOW.test(TYPES[ctrl.type] || '') || /i2c|smbus/i.test(ctrl.location || '') ? 20 : 60, info: { location: ctrl.location, zones: fixed.map((z) => `${z.name} (${z.count})`) },
        }, c, i, fixed, this, ctrl));
        devices.get(id).legacyIds = [`openrgb:${base.replace(/#\d+$/, '')}:${i}`];
        identDevs.set(ident, [...(identDevs.get(ident) || []), devices.get(id)]);
      }
      // Jeder ARGB-Anschluss (Größe änderbar) wird ein eigenes Gerät – mit Form aus dem Scan-Assistenten
      for (const z of argb) {
        const shape = shapes[this.zoneKey(ctrl, z.idx)] || {};
        const fans = shape.kind === 'ring' ? Math.max(1, shape.fans || 1) : 0;
        const leds = fans ? fanRings(z.count, fans) : linearLeds(z.count);
        const id = `openrgb:${base}:z${z.idx}`;
        devices.set(id, new OpenRGBDevice({
          id, name: shape.name || `${z.name} · ${ctrl.name}`, vendor: ctrl.vendor || 'OpenRGB', type: fans ? 'fan' : 'ledstrip', driver: 'openrgb', leds,
          aspect: fans || null, maxFps: 60, info: { anschluss: z.name, controller: ctrl.name, leds: z.count },
        }, c, i, [z], this, ctrl));
        devices.get(id).legacyIds = [`openrgb:${base.replace(/#\d+$/, '')}:${i}:z${z.idx}`];
        identDevs.set(ident, [...(identDevs.get(ident) || []), devices.get(id)]);
      }
    }
    // erst jetzt austauschen – vorher verschwindet nichts
    this.devices = devices; this.ctrls = ctrls; this.empty = empty; this.hidden = hidden;
    if (dupes) this.log('warn', `OpenRGB meldet ${dupes} Gerät(e) doppelt – Duplikate ausgeblendet (läuft eine zweite OpenRGB-Instanz?)`);
    this.setStatus('ok', `${devices.size} Gerät(e) über OpenRGB (Protokoll v${this.proto})` + (empty.length ? ` · ${empty.length} Anschluss/Anschlüsse ohne LED-Anzahl` : '') + (failed ? ` · ${failed} Gerät(e) antworteten nicht (alter Stand behalten)` : '') + (dupes ? ` · ${dupes} Duplikat(e) ausgeblendet` : '') + (hidden.length ? ` · ${hidden.length} über eigene Treiber` : ''));
    this.emit('changed');
  }

  // ---------------- Anschluss-Scanner ----------------
  /** Alle ARGB-Anschlüsse, deren LED-Anzahl man einstellen kann */
  ports() {
    const out = []; const shapes = this.config.zones || {};
    for (const ctrl of this.ctrls || []) for (const z of ctrl.zones) {
      if (!z.resizable) continue;
      const key = this.zoneKey(ctrl, z.idx); const sh = shapes[key] || {};
      out.push({ id: `openrgb:${ctrl.index}:${z.idx}`, key, driver: 'openrgb', controller: ctrl.name, name: z.name, leds: z.count, max: Math.min(z.max, 200), min: z.min, kind: sh.kind || 'ring', fans: sh.fans || 1, label: sh.name || '' });
    }
    return out;
  }
  _port(id) {
    const [, ci, zi] = id.split(':').map(Number);
    const ctrl = (this.ctrls || []).find((c) => c.index === ci); const z = ctrl && ctrl.zones[zi];
    if (!z) throw new Error('Anschluss nicht gefunden');
    return { ctrl, z, ci, zi };
  }
  /** Zonengröße in der aktuell geladenen Liste setzen – Geräte teilen sich diese Zonen-Objekte */
  _setZoneCount(ci, zi, size) {
    const ctrl = (this.ctrls || []).find((c) => c.index === ci);
    if (ctrl && ctrl.zones[zi]) ctrl.zones[zi].count = size;
    for (const d of this.devices.values()) if (d.index === ci) for (const z of d.zones) if (z.idx === zi) z.count = size;
  }
  resize(ci, zi, size) { const b = Buffer.alloc(8); b.writeInt32LE(zi, 0); b.writeInt32LE(size, 4); this.client.send(ci, PKT.RESIZE_ZONE, b); }
  sendZone(ci, zi, colors) {
    const n = colors.length / 3; const p = Buffer.alloc(10 + n * 4);
    p.writeUInt32LE(p.length, 0); p.writeUInt32LE(zi, 4); p.writeUInt16LE(n, 8);
    for (let i = 0; i < n; i++) { p[10 + i * 4] = colors[i * 3]; p[11 + i * 4] = colors[i * 3 + 1]; p[12 + i * 4] = colors[i * 3 + 2]; }
    this.client.send(ci, PKT.UPDATE_ZONE, p);
  }
  async portBegin(id) {
    const { ctrl, z, ci, zi } = this._port(id);
    this.testing = { id, ci, zi, z, orig: z.count, size: Math.min(z.max, 200) };
    this.client.send(ci, PKT.CUSTOM_MODE);
    { const dm = findMode(ctrl, /^direct$/i); if (dm) this.client.send(ci, PKT.UPDATE_MODE, modePacket(dm, this.proto)); }
    this.ctrlState = {};
    this.resize(ci, zi, this.testing.size); // zum Testen auf Maximum, damit alle LEDs erreichbar sind
    return { max: this.testing.size };
  }
  async portShow(id, colors) { const t = this.testing; if (!t || t.id !== id) return; this._setZoneCount(t.ci, t.zi, t.size); this.sendZone(t.ci, t.zi, colors.subarray(0, t.size * 3)); }
  async portEnd(id, result) {
    const t = this.testing; this.testing = null;
    if (!t) return;
    const size = result ? Math.max(0, Math.min(t.size, result.leds)) : t.orig;
    this._setZoneCount(t.ci, t.zi, size); // sofort lokal übernehmen, bevor die Geräteliste neu geladen ist
    this.resize(t.ci, t.zi, size);
    if (result) {
      const ctrl = this.ctrls.find((c) => c.index === t.ci);
      const zones = { ...(this.config.zones || {}) };
      zones[this.zoneKey(ctrl, t.zi)] = { kind: result.kind, fans: result.fans, name: result.name || '' };
      this.config.zones = zones; this.emit('saveConfig', { zones });
    }
    setTimeout(() => this._enumerate().catch(() => {}), 700);
  }

  /** Was OpenRGB gefunden hat – für „Diagnose kopieren“ */
  /**
   * Verbindungstest: sendet jedem Controller direkt Rot (an der Effekt-Schleife vorbei) und liest zurück,
   * ob OpenRGB die Farben und den Direct-Modus übernommen hat. holdMs = so lange bleibt Rot zum Anschauen.
   */
  async selfTest(holdMs = 6000) {
    const c = this.client; if (!c) throw new Error('Nicht mit OpenRGB verbunden – Status auf der Integrationen-Seite prüfen.');
    const n = (await c.request(0, PKT.COUNT, undefined, 8000)).readUInt32LE(0);
    const read = async (i) => parseController(await c.request(i, PKT.DATA, this.proto > 0 ? u32(this.proto) : Buffer.alloc(0), 10000), this.proto);
    const RED = 0x0000ff; // OpenRGB-Farbformat 0x00BBGGRR
    const out = [];
    for (let i = 0; i < n; i++) {
      const row = { index: i };
      try {
        const before = await read(i);
        Object.assign(row, { name: before.name, location: before.location, leds: before.colors.length, modes: before.modes.map((m) => m.name), modeBefore: (before.modes[before.activeMode] || {}).name || '?' });
        const dm = findMode(before, /^direct$/i), sm = findMode(before, /^static$/i);
        if (dm && sm) { c.send(i, PKT.UPDATE_MODE, modePacket(sm, this.proto)); await sleep(150); }
        c.send(i, PKT.CUSTOM_MODE);
        if (dm) c.send(i, PKT.UPDATE_MODE, modePacket(dm, this.proto));
        const k = before.colors.length;
        if (k) { const p = Buffer.alloc(6 + k * 4); p.writeUInt32LE(p.length, 0); p.writeUInt16LE(k, 4); for (let j = 0; j < k; j++) p.writeUInt32LE(RED, 6 + j * 4); c.send(i, PKT.UPDATE_LEDS, p); }
        await sleep(500);
        const after = await read(i);
        row.modeAfter = (after.modes[after.activeMode] || {}).name || '?';
        row.redStored = after.colors.length ? after.colors.filter((x) => (x & 0xffffff) === RED).length + '/' + after.colors.length : 'keine LEDs';
        row.ok = !!after.colors.length && after.colors.every((x) => (x & 0xffffff) === RED);
        row.usedByAleRGB = [...this.devices.values()].some((d) => d.target() === i);
        // Zweite Methode prüfen: pro Zone (UpdateZone) Grün senden und zurücklesen
        const GREEN = 0x00ff00; let zi = 0;
        for (const z of after.zones) { if (z.count) { const p = Buffer.alloc(10 + z.count * 4); p.writeUInt32LE(p.length, 0); p.writeUInt32LE(zi, 4); p.writeUInt16LE(z.count, 8); for (let j = 0; j < z.count; j++) p.writeUInt32LE(GREEN, 10 + j * 4); c.send(i, PKT.UPDATE_ZONE, p); } zi++; }
        if (after.colors.length) { await sleep(400); const z2 = await read(i); row.zoneUpdateWorks = z2.colors.every((x) => (x & 0xffffff) === GREEN); }
        // wieder Rot zum Anschauen
        if (k) { const p = Buffer.alloc(6 + k * 4); p.writeUInt32LE(p.length, 0); p.writeUInt16LE(k, 4); for (let j = 0; j < k; j++) p.writeUInt32LE(RED, 6 + j * 4); c.send(i, PKT.UPDATE_LEDS, p); }
      } catch (e) { row.error = e.message; }
      out.push(row);
    }
    await sleep(holdMs);
    for (const k in this.ctrlState || {}) this.ctrlState[k] = { kicked: true }; // danach Modus wieder normal setzen
    for (const d of this.devices.values()) d._last = null;
    return { protocol: this.proto, controllers: n, results: out };
  }
  report() {
    return {
      admin: !!this.config.admin, exe: this.exe || this.config.exePath || null, notInstalled: !!this.notInstalled, protocol: this.proto,
      controllers: (this.ctrls || []).map((c) => ({ name: c.name, vendor: c.vendor, type: TYPES[c.type] || c.type, location: c.location, activeMode: (c.modes[c.activeMode] || {}).name, modes: c.modes.map((m) => m.name), zones: c.zones.map((z) => ({ name: z.name, leds: z.count, min: z.min, max: z.max, resizable: !!z.resizable })) })),
    };
  }
  async stop() { this.stopped = true; clearTimeout(this._relist); clearInterval(this._poll); if (this.client) { this.client.onClose = null; this.client.close(); this.client = null; } this.clearDevices(); this.setStatus('stopped'); }
  async diagnose() {
    const out = [];
    if (this.empty && this.empty.length) out.push({ level: 'warn', text: `Anschlüsse ohne LED-Anzahl: ${this.empty.join('; ')}. Auf der Geräte-Seite „Anschlüsse scannen“ klicken – der Assistent stellt die LED-Anzahl ein.` });
    return out;
  }
}
/** Mehrere Lüfter in Reihe an einem Anschluss: LEDs gleichmäßig auf Ringe nebeneinander verteilen */
function fanRings(n, fans) {
  const per = Math.floor(n / fans); const out = [];
  for (let f = 0; f < fans; f++) { const cnt = f === fans - 1 ? n - per * (fans - 1) : per; for (const p of ringLeds(cnt)) out.push({ x: (f + 0.1 + p.x * 0.8) / fans, y: 0.1 + p.y * 0.8 }); }
  return out;
}
function u32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; }
function i32(v) { const b = Buffer.alloc(4); b.writeInt32LE(v); return b; }
function u16(v) { const b = Buffer.alloc(2); b.writeUInt16LE(v); return b; }

module.exports = OpenRGBDriver;
module.exports._test = { parseController, ledLayout, fanRings };

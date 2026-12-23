'use strict';
/**
 * Erkennt andere RGB-Programme, die dieselben Geräte ansteuern (SignalRGB, Armoury Crate, MSI Center …).
 * Laufen sie parallel, überschreiben sie AleRGBs Farben oder sperren den Zugriff – dann wirken Geräte „nicht erkannt“.
 */
const EventEmitter = require('events');
const { execFile } = require('child_process');

const APPS = [
  { id: 'signalrgb', name: 'SignalRGB', re: /^(SignalRgb|SignalRgbLauncher|SignalRGB)\.exe$/i, affects: 'Mainboard-ARGB, Lüfter, Tastaturen, Mäuse – praktisch alle Geräte', autostart: 'In SignalRGB unter Einstellungen „Mit Windows starten“ ausschalten.' },
  { id: 'armoury', services: ['LightingService'], name: 'ASUS Armoury Crate / Aura', re: /^(ArmouryCrate|ArmouryCrate\.UserSessionHelper|LightingService|AuraService|ArmourySocketServer|AacAmbientLighting)\.exe$/i, affects: 'ASUS-Mainboard-Licht, ARGB-Anschlüsse und RAM', autostart: 'Am saubersten mit dem „Armoury Crate Uninstall Tool“ von ASUS entfernen.', service: true },
  { id: 'msi', name: 'MSI Center / Mystic Light', re: /^(MSI\.CentralServer|MysticLight.*|MSI_Center.*|LEDKeeper2)\.exe$/i, affects: 'MSI-Mainboard-Licht und ARGB-Anschlüsse', autostart: 'In MSI Center das Modul „Mystic Light“ deinstallieren.', service: true },
  { id: 'gigabyte', name: 'Gigabyte RGB Fusion / GCC', re: /^(RGBFusion|GCC|GigabyteControlCenter|RGBFusion2)\.exe$/i, affects: 'Gigabyte-Mainboard-Licht', autostart: 'RGB Fusion in den Autostart-Einstellungen von Windows deaktivieren.' },
  { id: 'asrock', name: 'ASRock Polychrome', re: /^(Polychrome.*|ASRPolychrome.*)\.exe$/i, affects: 'ASRock-Mainboard-Licht', autostart: 'Polychrome RGB in den Autostart-Einstellungen von Windows deaktivieren.' },
  { id: 'lianli', name: 'Lian Li L-Connect', re: /^(L-Connect.*|LConnect.*)\.exe$/i, affects: 'Lian-Li-Lüfter und -Hubs', autostart: 'In L-Connect den Autostart ausschalten.' },
  { id: 'cam', name: 'NZXT CAM', re: /^(NZXT CAM|CAM|NZXT\.CAM.*|CAM_?Service|NZXTCAM.*|CAMService)\.exe$/i, affects: 'NZXT-Kraken, NZXT-Lüfter und -Controller', autostart: 'In CAM unter Einstellungen „Mit Windows starten“ ausschalten.' },
  { id: 'aurasync', name: 'ASUS Aura Creator', re: /^(Aura|AuraCreator)\.exe$/i, affects: 'ASUS-RGB', autostart: '' },
];

function tasklist() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  return new Promise((res) => execFile('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 8 << 20 }, (e, out) => {
    res([...new Set(String(out || '').split(/\r?\n/).map((l) => (l.match(/^"([^"]+)"/) || [])[1]).filter(Boolean))]);
  }));
}

class Conflicts extends EventEmitter {
  constructor(log) { super(); this.log = log; this.found = []; }
  start() { this.check(); this.timer = setInterval(() => this.check(), 15000); }
  stop() { clearInterval(this.timer); }
  async check() {
    const procs = await tasklist();
    const found = APPS.map((a) => ({ ...a, re: undefined, processes: procs.filter((p) => a.re.test(p)) })).filter((a) => a.processes.length);
    const key = found.map((f) => f.id + f.processes.join()).join('|');
    if (key !== this.key) { this.key = key; this.found = found; this.emit('changed'); if (found.length) this.log('warn', 'Andere RGB-Software läuft: ' + found.map((f) => f.name).join(', ')); }
    return this.found;
  }
  /** Beendet die Prozesse eines Programms. Dienste brauchen oft Adminrechte – dann gibt es einen Hinweis. */
  async kill(id) {
    const app = this.found.find((f) => f.id === id); if (!app) return { message: 'Läuft nicht mehr.' };
    const failed = [];
    for (const p of app.processes) await new Promise((r) => execFile('taskkill', ['/IM', p, '/F', '/T'], { windowsHide: true }, (e) => { if (e) failed.push(p); r(); }));
    await this.check();
    if (failed.length) throw new Error(`${app.name}: ${failed.join(', ')} ließ sich nicht beenden${app.service ? ' (Windows-Dienst – braucht Adminrechte)' : ''}. ${app.autostart || 'Bitte im Task-Manager beenden.'}`);
    return { message: `${app.name} beendet. ${app.autostart}` };
  }
  /**
   * Mit Adminrechten beenden (UAC): Prozesse beenden, zugehörige Dienste stoppen,
   * optional deren Autostart abschalten (lässt sich in „Dienste“ jederzeit wieder einschalten).
   */
  async killAdmin(id, disableAutostart) {
    const app = this.found.find((f) => f.id === id); if (!app) return { message: 'Läuft nicht mehr.' };
    const cmds = app.processes.map((p) => `taskkill /F /T /IM "${p}"`);
    for (const svc of app.services || []) { cmds.push(`sc stop ${svc}`); if (disableAutostart) cmds.push(`sc config ${svc} start= disabled`); }
    const ps = `Start-Process -FilePath cmd.exe -ArgumentList '/c ${cmds.join(' & ').replace(/'/g, "''")}' -Verb RunAs -WindowStyle Hidden -Wait`;
    await new Promise((r) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true }, () => r()));
    await new Promise((r) => setTimeout(r, 1500));
    await this.check();
    if (this.found.find((f) => f.id === id)) throw new Error(`${app.name} läuft weiterhin – wurde die Windows-Abfrage abgelehnt? ${app.autostart}`);
    return { message: `${app.name} beendet${disableAutostart && app.services ? ' und Autostart des Dienstes abgeschaltet' : ''}.` };
  }
  state() { return this.found.map(({ re, ...f }) => f); }
}
module.exports = { Conflicts, APPS };

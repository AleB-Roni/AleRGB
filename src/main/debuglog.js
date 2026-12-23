'use strict';
/**
 * Debug-Protokoll: schreibt – wenn eingeschaltet – alle Meldungen, Treiber-Statuswechsel,
 * Abstürze und Oberflächen-Fehler in eine Textdatei, die man zur Fehlersuche weitergeben kann.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const MAX = 10 * 1024 * 1024; // ab 10 MB wird die Datei rotiert

class DebugLog {
  constructor(dir, version) { this.dir = path.join(dir, 'logs'); this.version = version; this.enabled = false; this.file = null; }
  setEnabled(on) {
    if (on === this.enabled) return;
    this.enabled = on;
    if (on) { fs.mkdirSync(this.dir, { recursive: true }); this.file = path.join(this.dir, `alergb-debug-${new Date().toISOString().slice(0, 10)}.log`); this.write('info', '===== Debug-Protokoll gestartet =====\n' + this.systemInfo()); }
    else this.write('info', '===== Debug-Protokoll beendet =====', true);
  }
  systemInfo() {
    const cpu = os.cpus()[0];
    return [`AleRGB ${this.version}`, `Windows/OS: ${os.type()} ${os.release()} (${os.arch()})`, `CPU: ${cpu ? cpu.model : '?'} · ${os.cpus().length} Threads`, `RAM: ${Math.round(os.totalmem() / 1e9)} GB`, `Zeit: ${new Date().toString()}`].map((l) => '  ' + l).join('\n');
  }
  write(level, msg, force) {
    if ((!this.enabled && !force) || !this.file) return;
    const line = `${new Date().toISOString()} [${String(level).toUpperCase().padEnd(5)}] ${String(msg).replace(/\n/g, '\n    ')}\n`;
    try {
      if (fs.existsSync(this.file) && fs.statSync(this.file).size > MAX) fs.renameSync(this.file, this.file.replace(/\.log$/, `-${Date.now()}.log`));
      fs.appendFileSync(this.file, line);
    } catch {}
  }
  info() {
    let size = 0; try { size = this.file && fs.existsSync(this.file) ? fs.statSync(this.file).size : 0; } catch {}
    return { enabled: this.enabled, file: this.file, dir: this.dir, size };
  }
  clear() { try { if (this.file) fs.writeFileSync(this.file, ''); this.write('info', '===== Protokoll geleert =====\n' + this.systemInfo()); } catch {} }
  /** Exportiert Protokoll + aktuellen Zustand in eine Datei */
  exportTo(dest, extra) {
    let body = ''; try { body = this.file && fs.existsSync(this.file) ? fs.readFileSync(this.file, 'utf8') : ''; } catch {}
    const head = `AleRGB Debug-Export · ${new Date().toISOString()}\n${this.systemInfo()}\n\n===== Zustand =====\n${JSON.stringify(extra, null, 2)}\n\n===== Protokoll =====\n`;
    fs.writeFileSync(dest, head + (body || '(leer – Debug-Protokoll war nicht eingeschaltet)\n'));
  }
}
module.exports = DebugLog;

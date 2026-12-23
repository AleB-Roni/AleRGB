'use strict';
/**
 * Temperaturen für die Kraken-Systemanzeige.
 * CPU/GPU kommen vom Lüfter-Dienst (LibreHardwareMonitor, Adminrechte). Ohne ihn: GPU-Temperatur
 * bei NVIDIA über nvidia-smi (keine Adminrechte nötig). Wasser & Pumpe kommen von der Kraken.
 */
const { execFile } = require('child_process');
const os = require('os');

class SysStats {
  constructor(fans, kraken) { this.fans = fans; this.kraken = kraken; this.nv = null; this.cpuPrev = os.cpus(); this.load = 0; }
  start() {
    this.t = setInterval(() => { this._cpuLoad(); this._nvidia(); }, 2000);
    this._nvidia();
  }
  stop() { clearInterval(this.t); }
  _cpuLoad() {
    const now = os.cpus(); let idle = 0, total = 0;
    now.forEach((c, i) => { const p = this.cpuPrev[i] || c; for (const k in c.times) total += c.times[k] - p.times[k]; idle += c.times.idle - p.times.idle; });
    this.cpuPrev = now; this.load = total ? Math.round((1 - idle / total) * 100) : 0;
  }
  _nvidia() {
    if (this.nvMissing || process.platform !== 'win32') return;
    execFile('nvidia-smi', ['--query-gpu=temperature.gpu,utilization.gpu,name', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 4000 }, (e, out) => {
      if (e) { if (e.code === 'ENOENT') this.nvMissing = true; return; }
      const [t, u, name] = String(out).split('\n')[0].split(',').map((x) => x.trim());
      this.nv = { temp: Number(t), load: Number(u), name };
    });
  }
  /** Aktuelle Werte; null = nicht verfügbar */
  get() {
    const key = this.fans && this.fans.status === 'running' ? this.fans.keyTemps() : {};
    const ks = this.kraken.k && this.kraken.k.status;
    const gpuTemp = key.gpu ? key.gpu.value : this.nv ? this.nv.temp : null;
    return {
      cpu: key.cpu ? Math.round(key.cpu.value) : null, cpuLoad: this.load,
      gpu: gpuTemp !== null && Number.isFinite(gpuTemp) ? Math.round(gpuTemp) : null, gpuLoad: this.nv ? this.nv.load : null,
      liquid: ks ? Math.round(ks.temp * 10) / 10 : null, pump: ks ? ks.pumpRpm : null, fan: ks ? ks.fanRpm : null,
      time: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
      // Warum fehlt die CPU-Temperatur? → passender Hinweis in der App
      cpuSource: key.cpu ? 'sensor' : !this.fans || this.fans.status !== 'running' ? 'needs-fanservice' : this.fans.pawnio === false ? 'no-pawnio' : 'no-sensor',
    };
  }
}
module.exports = SysStats;

'use strict';
/**
 * Updates aus der App heraus: prüft die GitHub-Releases von AleB-Roni/AleRGB (latest.yml),
 * lädt das neue Setup im Hintergrund (Delta per Blockmap, wenn möglich) und installiert es mit Neustart.
 */
const EventEmitter = require('events');
const { app } = require('electron');
let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch { autoUpdater = null; }

const SIX_HOURS = 6 * 60 * 60 * 1000;

class Updater extends EventEmitter {
  constructor(config, log) {
    super();
    this.config = config; this.log = log;
    this.state = { status: 'idle', current: app.getVersion(), latest: null, notes: '', progress: 0, error: null, checkedAt: null };
    this.supported = !!autoUpdater && (app.isPackaged || !!process.env.ALERGB_DEV_UPDATE);
    if (!this.supported) { this.state.status = 'unsupported'; return; }
    if (process.env.ALERGB_DEV_UPDATE) {
      // Nur zum Testen: Windows-Updater auch in der Entwicklungsumgebung verwenden
      if (process.platform !== 'win32') autoUpdater = new (require('electron-updater').NsisUpdater)();
      autoUpdater.forceDevUpdateConfig = true; autoUpdater.updateConfigPath = process.env.ALERGB_DEV_UPDATE;
    }
    // Update-Quelle: GitHub-Releases. Falls app-update.yml im Installer fehlt, direkt setzen.
    if (!process.env.ALERGB_DEV_UPDATE && !require('fs').existsSync(require('path').join(process.resourcesPath || '', 'app-update.yml'))) {
      autoUpdater.setFeedURL({ provider: 'github', owner: 'AleB-Roni', repo: 'AleRGB', releaseType: 'release' });
    }
    autoUpdater.autoDownload = false;          // erst nach Klick bzw. Einstellung
    autoUpdater.autoInstallOnAppQuit = true;   // bereits geladenes Update beim Beenden installieren
    autoUpdater.allowPrerelease = false;
    autoUpdater.logger = { info: (m) => log('info', 'Update: ' + m), warn: (m) => log('warn', 'Update: ' + m), error: (m) => log('warn', 'Update: ' + m), debug: () => {} };
    autoUpdater.on('checking-for-update', () => this._set({ status: 'checking', error: null }));
    autoUpdater.on('update-not-available', () => this._set({ status: 'uptodate', checkedAt: Date.now() }));
    autoUpdater.on('update-available', (info) => {
      this._set({ status: 'available', latest: info.version, notes: notesText(info.releaseNotes), checkedAt: Date.now() });
      if (this.settings.autoDownload) this.download();
    });
    autoUpdater.on('download-progress', (p) => this._set({ status: 'downloading', progress: Math.round(p.percent || 0), speed: p.bytesPerSecond }));
    autoUpdater.on('update-downloaded', (info) => this._set({ status: 'ready', latest: info.version, progress: 100 }));
    autoUpdater.on('error', (e) => this._set({ status: 'error', error: friendly(e) }));
  }
  get settings() { return { autoCheck: true, autoDownload: false, ...(this.config.get('updates') || {}) }; }
  save(patch) { this.config.set('updates', { ...this.settings, ...patch }); this.emit('changed'); }
  _set(patch) { Object.assign(this.state, patch); this.emit('changed'); }

  start() {
    if (!this.supported || !this.settings.autoCheck) return;
    this.first = setTimeout(() => this.check(true), 15000); // kurz nach dem Start, ohne ihn zu bremsen
    this.timer = setInterval(() => this.settings.autoCheck && this.check(true), SIX_HOURS);
  }
  async check(silent) {
    if (!this.supported) throw new Error('Updates funktionieren nur in der installierten App (nicht im Entwicklungsmodus).');
    if (['checking', 'downloading'].includes(this.state.status)) return this.state;
    try { await autoUpdater.checkForUpdates(); }
    catch (e) { this._set({ status: 'error', error: friendly(e) }); if (!silent) throw new Error(friendly(e)); }
    return this.state;
  }
  async download() {
    if (this.state.status === 'downloading' || this.state.status === 'ready') return;
    this._set({ status: 'downloading', progress: 0 });
    try { await autoUpdater.downloadUpdate(); }
    catch (e) { this._set({ status: 'error', error: friendly(e) }); throw new Error(friendly(e)); }
  }
  /** Beendet AleRGB, installiert still und startet die neue Version */
  install() {
    if (this.state.status !== 'ready') throw new Error('Es ist noch kein Update heruntergeladen.');
    this.log('info', `Update: installiere ${this.state.latest} und starte neu`);
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
  }
  stop() { clearTimeout(this.first); clearInterval(this.timer); }
  publicState() { return { ...this.state, supported: this.supported, settings: this.settings }; }
}

function notesText(n) {
  if (!n) return '';
  const raw = Array.isArray(n) ? n.map((x) => x.note || '').join('\n\n') : String(n);
  // GitHub liefert HTML – für die Anzeige in reinen Text mit Zeilenumbrüchen wandeln
  return raw.replace(/<\/(p|h\d|li|ul|ol)>/gi, '\n').replace(/<li>/gi, '• ').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();
}
function friendly(e) {
  const m = String((e && e.message) || e);
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::ERR|getaddrinfo/i.test(m)) return 'Keine Internetverbindung zu GitHub.';
  if (/404|Cannot find latest\.yml|No published versions/i.test(m)) return 'Auf GitHub wurde noch kein passendes Release gefunden.';
  if (/sha512 checksum mismatch/i.test(m)) return 'Download beschädigt – bitte erneut versuchen.';
  return m.split('\n')[0].slice(0, 200);
}

module.exports = { Updater, notesText };

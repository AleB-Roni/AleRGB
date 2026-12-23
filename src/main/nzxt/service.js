'use strict';
/** Verbindet den Kraken automatisch, liest Messwerte und wendet gespeicherte Einstellungen an. */
const EventEmitter = require('events');
const { Kraken, PRESETS } = require('./kraken');

const DEFAULTS = { pump: { mode: 'preset', preset: 'balanced', duty: 70 }, fan: { mode: 'preset', preset: 'balanced', duty: 50 }, brightness: null, orientation: null, display: null };

class KrakenService extends EventEmitter {
  constructor(config, log) {
    super();
    this.config = config; this.log = log; this.k = null; this.busy = null; this.fails = 0; this.liveErrors = 0;
  }
  get settings() { const s = this.config.get('kraken') || {}; return { ...DEFAULTS, ...s, pump: { ...DEFAULTS.pump, ...(s.pump || {}) }, fan: { ...DEFAULTS.fan, ...(s.fan || {}) } }; }
  save(patch) { this.config.set('kraken', { ...this.settings, ...patch }); }
  start() {
    this._tick(); this.timer = setInterval(() => this._tick(), 2000);
    // Live-Systemanzeige: alle 2 s ein neues Bild anfordern (Renderer zeichnet, wir übertragen)
    this.liveTimer = setInterval(() => {
      if (this.settings.display !== 'live' || !this.k || !this.k.connected || !this.k.hasLcd || this.busy || this.liveBusy) return;
      this.emit('liveRequest');
    }, 2000);
  }
  get liveCfg() { return { values: ['cpu', 'gpu', 'liquid'], style: 'rings', accent: '#8b5cf6', ...(this.settings.live || {}) }; }
  async startLive(cfg) { this._need(); this.save({ display: 'live', live: { ...this.liveCfg, ...(cfg || {}) } }); this.emit('changed'); this.emit('liveRequest'); }
  async stopLive() { this.save({ display: 'liquid' }); if (this.k) { await this.k.endLive(); await this.k.showLiquid().catch(() => {}); } this.emit('changed'); }
  async liveFrame(payload) {
    if (this.settings.display !== 'live' || !this.k || this.liveBusy) return;
    this.liveBusy = true;
    try { await this.k.liveFrame(payload); this.liveErrors = 0; }
    catch (e) { if (++this.liveErrors === 3) this.log('warn', 'Kraken-Systemanzeige: ' + e.message); }
    finally { this.liveBusy = false; }
  }
  async _tick() {
    if (this._ticking) return; this._ticking = true;
    try {
      if (!this.k || !this.k.connected) {
        if (!Kraken.find()) { if (this.k) { this.k = null; this.emit('changed'); } return; }
        if (this.retryAt && Date.now() < this.retryAt) return;
        const k = new Kraken(this.log);
        k.on('changed', () => this.emit('changed'));
        if (await k.connect()) { this.k = k; this.lastProbe = k.probe; await this.applySaved(); }
        else { this.lastError = k.error; this.lastProbe = k.probe; this.retryAt = Date.now() + 15000; }
        this.emit('changed');
        return;
      }
      if (!this.busy) {
        try { await this.k.readStatus(); this.fails = 0; }
        catch (e) { if (++this.fails >= 3) { this.log('warn', 'Kraken antwortet nicht mehr – verbinde neu'); await this.k.close(); this.k = null; this.fails = 0; } }
        this.emit('changed');
      }
    } catch (e) { this.log('warn', 'Kraken: ' + e.message); }
    finally { this._ticking = false; }
  }
  async applySaved() {
    const s = this.settings;
    for (const ch of this.k.channels()) await this.applySpeed(ch, s[ch]).catch((e) => this.log('warn', `Kraken ${ch}: ${e.message}`));
    if (this.k.hasLcd && s.brightness !== null) await this.k.setBrightness(s.brightness).catch(() => {});
  }
  async applySpeed(ch, cfg) {
    // Stopp-Schutz: Werte zwischen 0 und Mindestleistung anheben (0 = gewollt aus bleibt erlaubt)
    const stop = ((this.settings.minDuty || {})[ch]) || 0;
    const lift = (d) => (d > 0 && d < stop ? stop : d);
    if (cfg.mode === 'fixed') return this.k.setFixed(ch, lift(cfg.duty));
    const pts = cfg.mode === 'curve' && Array.isArray(cfg.points) ? cfg.points : (PRESETS[cfg.preset] || PRESETS.balanced)[ch];
    return this.k.setCurve(ch, pts.map(([t, d]) => [t, lift(d)]));
  }
  async setMinDuty(ch, v) {
    const m = { ...(this.settings.minDuty || {}) }; if (v > 0) m[ch] = Math.min(90, v); else delete m[ch];
    this.save({ minDuty: m });
    if (this.k && this.k.connected) await this.applySpeed(ch, this.settings[ch]);
    this.emit('changed');
  }
  _need() { if (!this.k || !this.k.connected) throw new Error('Kein NZXT Kraken verbunden.'); return this.k; }
  /** Pumpe/Radiator erkennen: kurz hoch- und runterdrehen, danach wieder die normale Einstellung */
  async identify(ch) {
    const k = this._need();
    const low = ch === 'pump' ? 30 : 20;
    for (const v of [100, low, 100, low]) { await k.setFixed(ch, v); await new Promise((r) => setTimeout(r, 1700)); }
    await this.applySpeed(ch, this.settings[ch]);
  }
  async setSpeed(ch, cfg) { const k = this._need(); const s = this.settings; s[ch] = { ...s[ch], ...cfg }; this.save({ [ch]: s[ch] }); await this.applySpeed(ch, s[ch]); this.emit('changed'); }
  /** Profil anwenden; ohne verbundene Kraken nur speichern (wird beim Verbinden übernommen) */
  async applyProfile(kr) {
    // ersetzen statt mischen, damit keine alten Kurvenpunkte hängen bleiben (feste Leistung bleibt als Startwert)
    for (const ch of ['pump', 'fan']) if (kr[ch]) this.save({ [ch]: { ...DEFAULTS[ch], duty: this.settings[ch].duty, ...kr[ch] } });
    if (this.k && this.k.connected) for (const ch of this.k.channels()) if (kr[ch]) await this.applySpeed(ch, this.settings[ch]).catch((e) => this.log('warn', `Kraken ${ch}: ${e.message}`));
    this.emit('changed');
  }
  async setBrightness(v) { const k = this._need(); await k.setBrightness(v); this.save({ brightness: v }); this.emit('changed'); }
  async setOrientation(deg) { const k = this._need(); await k.setOrientation(deg); this.save({ orientation: deg }); this.emit('changed'); }
  async showLiquid() { const k = this._need(); await k.endLive(); await k.showLiquid(); this.save({ display: 'liquid' }); this.emit('changed'); }
  async upload(kind, data, name) {
    const k = this._need();
    if (this.settings.display === 'live') { this.save({ display: kind }); await k.endLive(); } // eigenes Bild beendet die Live-Anzeige
    this.busy = kind; this.emit('changed');
    try {
      if (kind === 'gif') await k.uploadGif(Buffer.from(data)); else await k.uploadImage(new Uint8Array(data));
      this.save({ display: kind, displayName: name || null });
      this.log('info', `Kraken: ${kind === 'gif' ? 'GIF' : 'Bild'} übertragen (${(data.byteLength / 1024).toFixed(0)} KB)`);
    } finally { this.busy = null; this.emit('changed'); }
  }
  state() {
    const base = this.k ? this.k.toJSON() : { connected: false, error: this.lastError || null, probe: this.lastProbe || null };
    return { ...base, busy: this.busy, live: this.liveCfg, settings: this.settings, presets: Object.fromEntries(Object.entries(PRESETS).map(([k, v]) => [k, { label: v.label, pump: v.pump, fan: v.fan }])) };
  }
  retry() { this.retryAt = 0; this.lastError = null; this._tick(); }
  async stop() { clearInterval(this.timer); clearInterval(this.liveTimer); if (this.k) await this.k.close(); }
}
module.exports = KrakenService;

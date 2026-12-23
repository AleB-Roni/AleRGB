'use strict';
/**
 * Lüfterprofile: schalten Mainboard-Lüfter (Vorlage für alle) und Kraken-Pumpe/-Radiator auf einmal um.
 * Eingebaute Profile + eigene, gespeicherte Profile. Der Notlauf (100 % bei kritischer Temperatur)
 * bleibt bei jedem Profil aktiv, die Pumpe läuft nie unter 20 %.
 */
const BUILTIN = [
  { id: 'silent20', name: 'Lautlos 20 %', icon: 'moon', description: 'Alle Lüfter fest auf 20 % – kaum hörbar. Ideal zum Surfen, für Filme und nachts.',
    mb: { template: { mode: 'fixed', duty: 20 } }, kraken: { pump: { mode: 'preset', preset: 'silent' }, fan: { mode: 'fixed', duty: 20 } } },
  { id: 'quiet', name: 'Leise', icon: 'wind', description: 'Flache Kurve: bleibt im Alltag leise und dreht erst bei echter Last hoch.',
    mb: { template: { mode: 'curve', points: [[30, 20], [50, 30], [65, 45], [80, 100]] } }, kraken: { pump: { mode: 'preset', preset: 'silent' }, fan: { mode: 'preset', preset: 'silent' } } },
  { id: 'balanced', name: 'Ausgewogen', icon: 'fan', recommended: true, description: 'Gute Mischung aus Lautstärke und Kühlung – für die meisten die beste Wahl.',
    mb: { template: { mode: 'curve', points: [[30, 35], [50, 50], [65, 70], [80, 100]] } }, kraken: { pump: { mode: 'preset', preset: 'balanced' }, fan: { mode: 'preset', preset: 'balanced' } } },
  { id: 'performance', name: 'Leistung', icon: 'zap', description: 'Steile Kurve für Gaming und Rendern: niedrigere Temperaturen, hörbare Lüfter.',
    mb: { template: { mode: 'curve', points: [[30, 50], [50, 65], [65, 85], [75, 100]] } }, kraken: { pump: { mode: 'preset', preset: 'performance' }, fan: { mode: 'preset', preset: 'performance' } } },
  { id: 'max', name: 'Volle Leistung', icon: 'flame', description: 'Alles auf 100 % – für Benchmarks, Hitzewellen oder zum Testen.',
    mb: { template: { mode: 'fixed', duty: 100 } }, kraken: { pump: { mode: 'fixed', duty: 100 }, fan: { mode: 'fixed', duty: 100 } } },
  { id: 'zero', name: 'Lüfter aus bis 55 °C', icon: 'power', description: 'Gehäuse- und Radiator-Lüfter stehen im Leerlauf still und laufen erst bei Wärme an. Die Pumpe läuft immer.',
    mb: { template: { mode: 'curve', allowZero: true, points: [[30, 0], [55, 0], [65, 40], [75, 70], [85, 100]] } },
    kraken: { pump: { mode: 'preset', preset: 'silent' }, fan: { mode: 'curve', points: [[20, 0], [40, 0], [45, 40], [50, 70], [55, 100]] } } },
  { id: 'bios', name: 'BIOS-Standard', icon: 'refresh', description: 'Mainboard-Lüfter wieder vom BIOS steuern lassen, Kraken auf „Ausgewogen“.',
    mb: { template: { mode: 'bios' } }, kraken: { pump: { mode: 'preset', preset: 'balanced' }, fan: { mode: 'preset', preset: 'balanced' } } },
];

class FanProfiles {
  constructor(config, fans, kraken, log) { this.config = config; this.fans = fans; this.kraken = kraken; this.log = log; }
  get custom() { return this.config.get('fanProfiles') || []; }
  get active() { return this.config.get('fanProfileActive') || null; }
  list() { return { builtin: BUILTIN, custom: this.custom, active: this.active }; }
  find(id) { return BUILTIN.find((p) => p.id === id) || this.custom.find((p) => p.id === id); }
  async apply(id) {
    const p = this.find(id); if (!p) throw new Error('Profil nicht gefunden');
    this.fans.applyProfile(p.mb || {});
    await this.kraken.applyProfile(p.kraken || {});
    this.config.set('fanProfileActive', id);
    this.log('info', `Lüfterprofil „${p.name}“ aktiv`);
    return p;
  }
  /** Aktuelle Einstellungen (alle Lüfter + Kraken) als eigenes Profil speichern */
  save(name, id) {
    const fs = this.fans.settings, ks = this.kraken.settings;
    const snap = { mb: { template: fs.template || null, perFan: JSON.parse(JSON.stringify(fs.fans || {})) }, kraken: { pump: { ...ks.pump }, fan: { ...ks.fan } } };
    const list = this.custom.slice(); let p = id && list.find((x) => x.id === id);
    if (p) Object.assign(p, snap, name ? { name } : {});
    else { p = { id: 'f' + Date.now().toString(36), name: name || `Eigenes Profil ${list.length + 1}`, description: 'Eigenes Profil', ...snap }; list.push(p); }
    this.config.set('fanProfiles', list); this.config.set('fanProfileActive', p.id);
    return p.id;
  }
  remove(id) { this.config.set('fanProfiles', this.custom.filter((p) => p.id !== id)); if (this.active === id) this.config.set('fanProfileActive', null); }
  rename(id, name) { const list = this.custom.slice(); const p = list.find((x) => x.id === id); if (p) { p.name = name; this.config.set('fanProfiles', list); } }
}
module.exports = { FanProfiles, BUILTIN };
